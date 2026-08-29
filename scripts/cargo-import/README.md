# Cargo importer

`pnpm run import:cargo` is a local, deterministic dry run. It validates every
image manifest SHA-256 against the archived bytes, deduplicates media by hash,
and writes `migration/cargo-import/dry-run.json`.

The only write mode is `--apply-local`. It requires
`CLOUDFLARE_LOCAL_ONLY=true`, `PAYLOAD_DB_PUSH=true`, and a nonempty
`CLOUDFLARE_LOCAL_PERSIST_PATH` inside the repository's `.wrangler` directory.
No remote binding or remote apply mode is supported.
