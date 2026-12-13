# Flight log

## 2026-12-13 · M0 in progress

- Verified pi5 aarch64, Boat CLI 1.0.151, private GitHub origin, write-capable
  project deploy key, Claude Code model and effort flags, and T3 providers.
- Stopped tgu-base after verifying Node 24.22.1 LTS, pnpm 10.34.5,
  Bun 1.3.14, Playwright 1.66.0, rustc 1.97.1 with wasm32, wasm-pack
  0.15.1, ffmpeg 6.1.1 and Git 2.43.0. Exact snapshot generation 4 restored
  into tgu-review. Git fetch and browser readbacks repeated there.
- WebGL2 pixel probe passed in Chromium 160, Chrome 151, WebKit 27.2,
  Firefox 162. Edge 159 created a context too. Evidence in ignored
  artifacts/ops/base/base-graphics.log. This is tooling evidence only.
- GitHub rejected adding the new repo to the existing Boat CI installation
  with 403. Requested owner selection at 19:41 UTC. Retry after first workflow.
- A001 is the first architecture gate. No milestone or release claimed.
  Next up are pinned tooling, the empty scene, HTTPS isolation and flight foundations.
