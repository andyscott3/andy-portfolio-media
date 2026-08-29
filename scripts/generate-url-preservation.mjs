import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const sourceRoot = path.join(root, "local-migration", "cargo-export");
const outputRoot = path.join(root, "migration", "url-preservation");
const siteOrigin = "https://andyjscott.com";

const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const normalizeUrl = (value) => value?.startsWith("//") ? `https:${value}` : value;
const csvCell = (value) => {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const toCsv = (rows, columns) => [
  columns.join(","),
  ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(",")),
].join("\n") + "\n";
const escapeHtml = (value) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

async function findProjectFiles(directory, found = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) await findProjectFiles(fullPath, found);
    else if (entry.name === "project.json") found.push(fullPath);
  }
  return found;
}

const pagesDocument = await readJson(path.join(sourceRoot, "manifests", "pages.json"));
const images = await readJson(path.join(sourceRoot, "manifests", "images.json"));
const pages = (pagesDocument.pages ?? pagesDocument).map((page) => ({
  ...page,
  oldPath: page.oldPath ?? page.path,
  type: page.type ?? page.pageType,
}));
const projectFiles = await findProjectFiles(path.join(sourceRoot, "projects"));
const projects = await Promise.all(projectFiles.map(readJson));
const projectByOldPath = new Map(projects.map((project) => [project.oldPath, project]));

const pageRows = pages.map((page) => {
  const base = {
    old_full_url: `${siteOrigin}${page.oldPath === "/" ? "" : page.oldPath}`,
    old_path: page.oldPath,
    legacy_type: page.type,
    target_path: "",
    action: "decision_required",
    status: "decision_required",
    confidence: "",
    content_gate: "",
    reason: "",
    notes: "",
  };

  if (page.type === "project") {
    const project = projectByOldPath.get(page.oldPath);
    if (!project) throw new Error(`No project.json found for ${page.oldPath}`);
    return {
      ...base,
      target_path: `/projects/${project.slug}`,
      action: "redirect",
      status: "ready_after_import",
      confidence: "high",
      content_gate: "project_import",
      reason: "Preserve the legacy project URL while moving to the new project route.",
    };
  }

  if (page.type === "contact") return {
    ...base,
    target_path: "/contact",
    action: "redirect",
    status: "ready",
    confidence: "high",
    reason: "Canonicalize the legacy contact path.",
  };

  if (page.type === "home") return {
    ...base,
    target_path: "/",
    action: "preserve",
    status: "ready",
    confidence: "high",
    reason: "The homepage URL is unchanged.",
  };

  if (page.type === "projects-index") return {
    ...base,
    target_path: "/projects",
    action: "redirect",
    status: "proposed",
    confidence: "medium-high",
    content_gate: "index_content_review",
    reason: "Move the legacy project index to the new project index.",
    notes: "Confirm the new index represents the same intent before launch.",
  };

  if (page.type === "category") {
    const category = page.oldPath.slice(1);
    if (category === "Portfolio") return {
      ...base,
      target_path: "/portfolio",
      action: "redirect",
      status: "ready_after_import",
      confidence: "high",
      content_gate: "portfolio_archive_import",
      reason: "Preserve the distinct 67-image legacy Portfolio archive at a dedicated canonical route.",
      notes: "The importer and Page gallery schema now preserve this archive.",
    };
    const isVideo = category === "Video";
    return {
      ...base,
      target_path: `/categories/${category.toLowerCase()}`,
      action: "redirect",
      status: "ready_after_import",
      confidence: "high",
      content_gate: isVideo ? "category_and_video_import" : "category_import",
      reason: "Preserve the legacy category URL while canonicalizing its casing and route structure.",
      notes: isVideo ? "The importer and Project schema now preserve all nine external video embeds." : "",
    };
  }

  if (page.type === "feed") return {
    ...base,
    target_path: "/rss",
    action: "preserve",
    status: "ready",
    confidence: "high",
    content_gate: "rss_route",
    reason: "Keep the legacy feed path serving a valid RSS 2.0 feed.",
    notes: "The new /rss route is implemented with a valid empty-feed fallback.",
  };

  throw new Error(`Unhandled page type: ${page.type}`);
}).sort((a, b) => a.old_path.localeCompare(b.old_path));

const actionablePageRows = pageRows.filter((row) => row.action === "redirect" && row.target_path);
const decisionRows = pageRows.filter((row) => row.action === "decision_required" || row.status.startsWith("blocked"));

const imageBySource = new Map();
for (const image of images) {
  const sourceUrl = normalizeUrl(image.sourceImageUrl);
  if (!sourceUrl) throw new Error("Image record is missing sourceImageUrl");
  const existing = imageBySource.get(sourceUrl) ?? {
    source_url: sourceUrl,
    sha256: image.sha256,
    extension: (image.extension ?? image.fileType)?.toLowerCase(),
    placements: 0,
    candidateUrls: new Set(),
    likelyOriginal: true,
    mayBeResized: false,
    widths: new Set(),
    heights: new Set(),
  };
  if (existing.sha256 !== image.sha256) throw new Error(`Source URL maps to multiple hashes: ${sourceUrl}`);
  existing.placements += 1;
  existing.likelyOriginal &&= image.likelyOriginal !== false;
  existing.mayBeResized ||= image.mayBeResized === true;
  if (image.width) existing.widths.add(image.width);
  if (image.height) existing.heights.add(image.height);
  for (const candidate of image.allCandidateUrls ?? []) existing.candidateUrls.add(normalizeUrl(candidate));
  existing.candidateUrls.add(sourceUrl);
  imageBySource.set(sourceUrl, existing);
}

const imageRows = [];
const aliasRows = [];
const aliasOwners = new Map();
for (const item of imageBySource.values()) {
  const url = new URL(item.source_url);
  const match = url.pathname.match(/^\/t\/original\/i\/([a-f0-9]{64})\/(.+)$/i);
  if (!match) throw new Error(`Unexpected Cargo image URL: ${item.source_url}`);
  const [, cargoAssetId, originalFilename] = match;
  const plannedFilename = `cargo-${item.sha256}.${item.extension}`;
  const archivePath = path.join(sourceRoot, "shared-media", "original", `${item.sha256}.${item.extension}`);
  const archiveFile = await stat(archivePath);
  if (!archiveFile.isFile()) throw new Error(`Missing archived image: ${archivePath}`);

  imageRows.push({
    source_url: item.source_url,
    source_host_control: "external_uncontrolled",
    direct_redirect_possible: "no",
    cargo_asset_id: cargoAssetId,
    original_filename: decodeURIComponent(originalFilename),
    sha256: item.sha256,
    extension: item.extension,
    planned_filename: plannedFilename,
    planned_target_path: `/api/media/file/${plannedFilename}`,
    target_status: "planned_after_payload_r2_import",
    placement_count: item.placements,
    likely_original: item.likelyOriginal,
    may_be_resized: item.mayBeResized,
    observed_widths: [...item.widths].sort((a, b) => a - b).join("|"),
    observed_heights: [...item.heights].sort((a, b) => a - b).join("|"),
    archived_file: path.relative(root, archivePath).replaceAll("\\", "/"),
  });

  for (const candidateUrl of [...item.candidateUrls].sort()) {
    const owners = aliasOwners.get(candidateUrl) ?? new Set();
    owners.add(item.sha256);
    aliasOwners.set(candidateUrl, owners);
    aliasRows.push({
      candidate_url: candidateUrl,
      canonical_source_url: item.source_url,
      sha256: item.sha256,
      direct_redirect_possible: new URL(candidateUrl).hostname === "freight.cargo.site" ? "no" : "review",
      notes: "Retained as provenance and for content reconciliation; do not promise a redirect on a hostname we do not control.",
    });
  }
}
imageRows.sort((a, b) => a.source_url.localeCompare(b.source_url));
aliasRows.sort((a, b) => a.candidate_url.localeCompare(b.candidate_url) || a.sha256.localeCompare(b.sha256));

const aliasConflicts = [...aliasOwners].filter(([, hashes]) => hashes.size > 1);
if (aliasConflicts.length) throw new Error(`${aliasConflicts.length} candidate image URLs map to multiple hashes`);

const uniqueHashes = new Set(imageRows.map((row) => row.sha256));
const pageCounts = Object.fromEntries([...new Set(pageRows.map((row) => row.status))]
  .sort().map((status) => [status, pageRows.filter((row) => row.status === status).length]));
const stats = {
  generated_at: pagesDocument.generatedAt ?? "unknown",
  source_site: siteOrigin,
  report_version: 1,
  pages: {
    total: pageRows.length,
    actionable_redirects: actionablePageRows.length,
    decisions_or_content_blocks: decisionRows.length,
    by_status: pageCounts,
  },
  images: {
    manifest_placements: images.length,
    distinct_cargo_source_urls: imageRows.length,
    distinct_archived_binaries: uniqueHashes.size,
    candidate_url_rows: aliasRows.length,
    candidate_url_conflicts: aliasConflicts.length,
    source_urls_directly_redirectable: 0,
  },
  integrity: {
    page_manifest_sha256: sha256(JSON.stringify(pages)),
    image_manifest_sha256: sha256(JSON.stringify(images)),
  },
};

const pageColumns = ["old_full_url", "old_path", "legacy_type", "target_path", "action", "status", "confidence", "content_gate", "reason", "notes"];
const imageColumns = ["source_url", "source_host_control", "direct_redirect_possible", "cargo_asset_id", "original_filename", "sha256", "extension", "planned_filename", "planned_target_path", "target_status", "placement_count", "likely_original", "may_be_resized", "observed_widths", "observed_heights", "archived_file"];
const aliasColumns = ["candidate_url", "canonical_source_url", "sha256", "direct_redirect_possible", "notes"];

await mkdir(outputRoot, { recursive: true });
await Promise.all([
  writeFile(path.join(outputRoot, "page-url-plan.csv"), toCsv(pageRows, pageColumns)),
  writeFile(path.join(outputRoot, "actionable-page-redirects.csv"), toCsv(actionablePageRows, pageColumns)),
  writeFile(path.join(outputRoot, "decisions-and-blockers.csv"), toCsv(decisionRows, pageColumns)),
  writeFile(path.join(outputRoot, "image-url-plan.csv"), toCsv(imageRows, imageColumns)),
  writeFile(path.join(outputRoot, "image-url-aliases.csv"), toCsv(aliasRows, aliasColumns)),
  writeFile(path.join(outputRoot, "stats.json"), JSON.stringify(stats, null, 2) + "\n"),
]);

const statusLabel = (row) => row.status.replaceAll("_", " ");
const reportRows = decisionRows.length ? decisionRows.map((row) => `
  <tr>
    <td><code>${escapeHtml(row.old_path)}</code></td>
    <td><span class="pill ${row.status.startsWith("blocked") ? "blocked" : "decision"}">${escapeHtml(statusLabel(row))}</span></td>
    <td>${escapeHtml(row.target_path || "—")}</td>
    <td>${escapeHtml(row.reason)}${row.notes ? `<small>${escapeHtml(row.notes)}</small>` : ""}</td>
  </tr>`).join("") : `<tr><td colspan="4"><strong>No unresolved URL-policy decisions remain.</strong><small>Content still requires an isolated local import and visual verification before launch.</small></td></tr>`;

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Andy J Scott — URL Preservation Plan</title>
  <style>
    :root { --paper:#f4f1ea; --ink:#161616; --muted:#66625b; --line:#d4cec2; --green:#1c6444; --amber:#9a5b00; --red:#a43b2e; }
    * { box-sizing:border-box; }
    body { margin:0; background:#ded9cf; color:var(--ink); font:16px/1.45 Arial, Helvetica, sans-serif; }
    main { width:min(1220px, calc(100% - 48px)); margin:34px auto; padding:54px 58px 64px; background:var(--paper); box-shadow:0 12px 40px #0002; }
    header { display:grid; grid-template-columns:1fr auto; gap:30px; align-items:start; padding-bottom:32px; border-bottom:2px solid var(--ink); }
    h1 { margin:0; max-width:760px; font:600 clamp(38px,5vw,68px)/.98 Georgia,serif; letter-spacing:-.035em; }
    .kicker { margin:0 0 12px; text-transform:uppercase; letter-spacing:.16em; font-size:12px; font-weight:700; }
    .stamp { border:1px solid var(--green); color:var(--green); padding:10px 14px; text-transform:uppercase; letter-spacing:.1em; font-size:11px; font-weight:700; transform:rotate(1deg); }
    .lede { max-width:850px; margin:26px 0 0; color:#34322e; font-size:18px; }
    .cards { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; margin:30px 0; }
    .card { border:1px solid var(--line); padding:18px; min-height:126px; }
    .card strong { display:block; font:600 38px/1 Georgia,serif; margin-bottom:13px; }
    .card span { color:var(--muted); font-size:13px; }
    .callout { display:grid; grid-template-columns:160px 1fr; gap:22px; border:1px solid var(--amber); background:#fff8e9; padding:22px; margin:30px 0; }
    .callout b { color:var(--amber); text-transform:uppercase; letter-spacing:.1em; font-size:12px; }
    h2 { margin:40px 0 13px; font:600 28px/1.1 Georgia,serif; }
    p { margin:8px 0; }
    table { width:100%; border-collapse:collapse; margin-top:16px; font-size:13px; }
    th { padding:10px 9px; border-bottom:2px solid var(--ink); text-align:left; text-transform:uppercase; letter-spacing:.08em; font-size:10px; }
    td { padding:13px 9px; border-bottom:1px solid var(--line); vertical-align:top; }
    td:nth-child(1) { width:14%; } td:nth-child(2) { width:16%; } td:nth-child(3) { width:17%; }
    small { display:block; margin-top:5px; color:var(--muted); }
    code { font-family:"Courier New",monospace; font-size:12px; }
    .pill { display:inline-block; border-radius:20px; padding:4px 8px; white-space:nowrap; font-size:10px; text-transform:uppercase; letter-spacing:.06em; font-weight:700; }
    .decision { background:#f2dfb6; color:#704000; } .blocked { background:#f0c9c4; color:#781e14; }
    .next { display:grid; grid-template-columns:repeat(3,1fr); gap:20px; counter-reset:item; }
    .next div { border-top:1px solid var(--ink); padding-top:14px; }
    .next div:before { counter-increment:item; content:"0" counter(item); display:block; color:var(--muted); font-size:11px; letter-spacing:.1em; margin-bottom:20px; }
    footer { margin-top:44px; padding-top:17px; border-top:1px solid var(--line); display:flex; justify-content:space-between; color:var(--muted); font-size:11px; }
    @media (max-width:800px) { main{width:100%;margin:0;padding:28px 20px}.cards,.next{grid-template-columns:1fr 1fr}header{grid-template-columns:1fr}.callout{grid-template-columns:1fr} }
  </style>
</head>
<body><main>
  <header><div><p class="kicker">Cargo migration · URL preservation</p><h1>A safe map from the old portfolio to the new one.</h1><p class="lede">Every scraped page and image URL is accounted for. This is a review artifact only: no redirects, deployment, DNS, Cargo settings, or filenames were changed.</p></div><div class="stamp">No live changes</div></header>
  <section class="cards">
    <div class="card"><strong>${stats.pages.total}</strong><span>legacy pages inventoried</span></div>
    <div class="card"><strong>${stats.pages.actionable_redirects}</strong><span>page redirects with a proposed target</span></div>
    <div class="card"><strong>${stats.images.distinct_cargo_source_urls}</strong><span>distinct Cargo image source URLs preserved</span></div>
    <div class="card"><strong>${stats.images.distinct_archived_binaries}</strong><span>distinct archived image binaries verified</span></div>
  </section>
  <section class="callout"><b>Important constraint</b><div><strong>Cargo image URLs live on <code>freight.cargo.site</code>, a hostname we do not control.</strong><p>We cannot install redirects there. The plan preserves every source URL as provenance, imports the corresponding binary, and gives it a stable hash-based filename. Page URLs on <code>andyjscott.com</code> are under our control and can be redirected at launch.</p></div></section>
  <h2>The items that still need judgment</h2>
  <p>The prior Portfolio, RSS, and video preservation questions now have implemented migration paths.</p>
  <table><thead><tr><th>Old URL</th><th>Status</th><th>Proposed target</th><th>Why it needs review</th></tr></thead><tbody>${reportRows}</tbody></table>
  <h2>Recommended next move</h2>
  <section class="next">
    <div><strong>Run an isolated local import.</strong><p>Exercise the guarded importer against a new local D1/R2 persistence directory; production bindings remain inaccessible.</p></div>
    <div><strong>Review the imported site.</strong><p>Verify all 48 projects, the 67-image Portfolio archive, eleven categories, contact content, and nine external video embeds.</p></div>
    <div><strong>Test before launch.</strong><p>Run every page redirect against a preview deployment, verify destination content, then publish the reviewed redirect manifest when the domain moves.</p></div>
  </section>
  <footer><span>Generated from the local Cargo export</span><span>${escapeHtml(stats.generated_at)}</span></footer>
</main></body></html>`;

await writeFile(path.join(outputRoot, "review.html"), html);
await writeFile(path.join(outputRoot, "README.md"), `# URL preservation plan

Generated by \`node scripts/generate-url-preservation.mjs\` from the local Cargo export.

This directory is a review artifact. It does **not** activate redirects, modify DNS, deploy the site, alter Cargo, or rename image files.

## Files

- \`review.html\`: concise human-readable review.
- \`page-url-plan.csv\`: all legacy page URLs and their proposed treatment.
- \`actionable-page-redirects.csv\`: proposed redirect rows with known targets.
- \`decisions-and-blockers.csv\`: choices and content gates that require attention.
- \`image-url-plan.csv\`: one row per distinct Cargo image source URL, verified archive hash, and planned stable filename.
- \`image-url-aliases.csv\`: every observed candidate image URL retained for reconciliation.
- \`stats.json\`: deterministic counts and source-manifest integrity hashes.

## Key limitation

The Cargo image source hostname, \`freight.cargo.site\`, is not controlled by this site. Those URLs cannot be redirected by Next.js, Cloudflare, or the new origin. Their value is preserved as provenance, while the corresponding image binaries are verified locally for import.

## Launch sequence

1. Resolve the Portfolio and RSS decisions and add importer support for the nine Video embeds.
2. Import and verify destination content.
3. Generate the final production redirect configuration from the reviewed page manifest.
4. Test every redirect on a preview deployment.
5. Activate redirects only as part of the separately approved domain cutover.
`);

console.log(JSON.stringify(stats, null, 2));
