# SP-1 · Public indexing

Base `7bd0cfbafb`. The sitemap lists only the [homepage](https://thegreatunknown.space/),
`/play` and `/privacy.html`. The three documents
declare those canonical URLs in their static heads. The game keeps the
root URL for its social card. Aliases remain accessible. The crawl policy
excludes `/account` and `/api/` and points to the public sitemap.

The release inventory in `tools/host-build.ts` now requires both files.
Railway's Node entry and the release preview share this inventory and
MIME lookup. Vite initially returned `text/xml`, so the middleware now
selects `application/xml` for the exact sitemap path. The Caddy fallback,
since removed, declared both types. The Railway verification script checks both paths.

## Boat verification

Tests ran on `bx_42s8fyua` with Node 24.22.1 and pnpm 10.34.5 on 21 December 2026.

- The build, all three TypeScript checks, notice verification, focused
  ESLint and Prettier checks passed.
- The host, server policy and cloud suites passed 61 tests. The PostgreSQL
  deletion test skipped because no test database was configured.
- The indexing, HTTP, install and notices suites passed 26 Playwright cases.
  With scripts disabled, Chromium, Chrome and WebKit parsed the sitemap
  and verified canonical links on the three pages, both HTML aliases
  and a flight mode link.
- `node tests/host-https.ts --local` verified all 95 files over TLS 1.3
  in each browser. The crawl policy was 144 bytes and the sitemap 315.
- A loopback run of `node tools/cloud/server.ts` in guest mode checked
  both production Host values. GET and HEAD passed with identity and gzip.
  The original Railway root kept its flight entry and canonical `/play`.
  A robots parser confirmed the public pages and excluded account and API
  paths. Unknown text and XML paths returned 404.

## Limits

No public deployment, crawl or live account check. Caddy was unavailable
on this fork. The separate legacy Boat launcher `ops/serve.sh` rejects
a project directory that other users can read. In a private
fixture it also failed before listening because it flattens `host.ts`
without staging its relative `src/core/cloudProtocol.ts` dependency.
Reported to the lead. Railway and the tested loopback hosts start directly.
