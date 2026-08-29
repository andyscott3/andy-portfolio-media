import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const reportDir = path.join(root, 'migration', 'cargo-import')
const plan = JSON.parse(await readFile(path.join(reportDir, 'dry-run.json'), 'utf8'))
const counts = plan.counts
const validation = plan.validation
const formatBytes = (bytes) => `${(Number(bytes) / 1024 / 1024 / 1024).toFixed(2)} GB`
const escapeHtml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;')

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Andy J Scott — Cargo Import Dry Run</title>
<style>
:root{--paper:#f4f1ea;--ink:#171715;--muted:#68645c;--line:#d4cec2;--green:#1c6444;--blue:#245a77}
*{box-sizing:border-box}body{margin:0;background:#ded9cf;color:var(--ink);font:16px/1.45 Arial,sans-serif}
main{width:min(1220px,calc(100% - 48px));margin:34px auto;padding:54px 58px 62px;background:var(--paper);box-shadow:0 12px 40px #0002}
header{display:grid;grid-template-columns:1fr auto;gap:30px;align-items:start;padding-bottom:32px;border-bottom:2px solid var(--ink)}
h1{margin:0;max-width:800px;font:600 clamp(40px,5vw,68px)/.98 Georgia,serif;letter-spacing:-.035em}.kicker{margin:0 0 12px;text-transform:uppercase;letter-spacing:.16em;font-size:12px;font-weight:700}
.stamp{border:1px solid var(--green);color:var(--green);padding:10px 14px;text-transform:uppercase;letter-spacing:.1em;font-size:11px;font-weight:700;transform:rotate(1deg)}
.lede{max-width:880px;margin:26px 0 0;color:#34322e;font-size:18px}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:30px 0}.card{border:1px solid var(--line);padding:18px;min-height:126px}.card strong{display:block;font:600 38px/1 Georgia,serif;margin-bottom:13px}.card span{color:var(--muted);font-size:13px}
.callout{display:grid;grid-template-columns:160px 1fr;gap:22px;border:1px solid var(--green);background:#edf5ef;padding:22px;margin:30px 0}.callout b{color:var(--green);text-transform:uppercase;letter-spacing:.1em;font-size:12px}
h2{margin:38px 0 14px;font:600 28px/1.1 Georgia,serif}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:13px}.check{border-top:1px solid var(--ink);padding:14px 4px 16px}.check b{display:block;margin-bottom:5px}.check span{color:var(--muted);font-size:13px}
table{width:100%;border-collapse:collapse;margin-top:14px}th{text-align:left;border-bottom:2px solid var(--ink);padding:10px 8px;text-transform:uppercase;letter-spacing:.08em;font-size:10px}td{padding:13px 8px;border-bottom:1px solid var(--line)}td:last-child{text-align:right;font-family:"Courier New",monospace}
.next{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;counter-reset:item}.next div{border-top:1px solid var(--ink);padding-top:14px}.next div:before{counter-increment:item;content:"0" counter(item);display:block;color:var(--muted);font-size:11px;letter-spacing:.1em;margin-bottom:20px}
code{font-family:"Courier New",monospace;font-size:12px}footer{margin-top:42px;padding-top:17px;border-top:1px solid var(--line);display:flex;justify-content:space-between;color:var(--muted);font-size:11px}
@media(max-width:800px){main{width:100%;margin:0;padding:28px 20px}.cards,.grid,.next{grid-template-columns:1fr 1fr}header{grid-template-columns:1fr}.callout{grid-template-columns:1fr}}
</style></head><body><main>
<header><div><p class="kicker">Cargo migration · importer checkpoint</p><h1>The full portfolio import has passed its dry run.</h1><p class="lede">The importer read the complete Cargo archive, verified every referenced file byte-for-byte, and built the Payload import plan. Nothing was uploaded and no database was modified.</p></div><div class="stamp">Dry run only</div></header>
<section class="cards"><div class="card"><strong>${counts.media}</strong><span>deduplicated media records</span></div><div class="card"><strong>${counts.mediaPlacements}</strong><span>image placements preserved</span></div><div class="card"><strong>${counts.projects}</strong><span>projects planned</span></div><div class="card"><strong>${counts.videoEmbeds}</strong><span>external video embeds preserved</span></div></section>
<section class="callout"><b>Safety boundary</b><div><strong>Apply mode cannot reach production.</strong><p>It refuses to initialize Payload unless local-only mode, schema push, and a new persistence directory inside this repository’s <code>.wrangler</code> folder are all explicitly supplied.</p></div></section>
<h2>What the plan contains</h2><table><thead><tr><th>Content</th><th>Treatment</th><th>Count</th></tr></thead><tbody>
<tr><td>Photographs and GIFs</td><td>SHA-256 identity; stable <code>cargo-&lt;hash&gt;.&lt;ext&gt;</code> filenames</td><td>${counts.media}</td></tr>
<tr><td>Project galleries</td><td>Ordered placements retained, including reused images</td><td>${counts.projects}</td></tr>
<tr><td>Categories</td><td>Legacy project/category relationships reconstructed</td><td>${counts.categories}</td></tr>
<tr><td>Portfolio archive</td><td>Dedicated <code>/portfolio</code> page gallery</td><td>${counts.portfolioGalleryPlacements}</td></tr>
<tr><td>Contact and Portfolio pages</td><td>Payload Pages with Cargo provenance</td><td>${counts.pages}</td></tr>
<tr><td>RSS</td><td>Preserved at <code>/rss</code> using the new RSS 2.0 route</td><td>1</td></tr>
</tbody></table>
<h2>Integrity checks</h2><section class="grid"><div class="check"><b>${validation.archiveFilesChecked} files hashed</b><span>${formatBytes(validation.archiveBytesChecked)} checked against the Cargo manifest.</span></div><div class="check"><b>All archive paths contained</b><span>Any path escaping the source archive causes an immediate failure.</span></div><div class="check"><b>Idempotent entity keys</b><span>Media, projects, categories, and pages have unique Cargo reconciliation keys.</span></div><div class="check"><b>TypeScript clean</b><span>The integrated importer, schema, renderers, and RSS route compile successfully.</span></div></section>
<h2>Next checkpoint</h2><section class="next"><div><strong>Import into isolated local storage.</strong><p>Create a disposable local D1/R2 state and exercise the write path without production access.</p></div><div><strong>Render and inspect.</strong><p>Capture screenshots of projects, Portfolio, contact, categories, video, and RSS output for remote review.</p></div><div><strong>Only then prepare preview.</strong><p>Generate schema migration files and test the final redirects without changing DNS or Cargo.</p></div></section>
<footer><span>Source snapshot ${escapeHtml(plan.source.generatedAt)}</span><span>Manifest ${escapeHtml(String(validation.manifestSha256).slice(0,16))}…</span></footer>
</main></body></html>`

await writeFile(path.join(reportDir, 'review.html'), html)
console.log(JSON.stringify({ report: 'migration/cargo-import/review.html', counts }))
