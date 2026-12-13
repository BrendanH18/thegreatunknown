TASK: Add isolated, efficient production HTTPS serving behind the Boat proxy and real hosted probes.
BRANCH: feat/w10/host
WORKTREE: ~/tgu-worktrees/w10
RUN ON: tgu-run-w10 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: tools/host*, tools/server-policy.ts, tests/host*, ops/serve.sh, tests/perf/host*, tools/check-host*, tasks/w10/host/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — Current Three Vite static build and previewHeaders in tools/server-policy.ts. Keep the existing dev/QA server working.
CONTEXT: M0 integration will expose only built assets publicly on port 4173. No credentials in the server process. Worker checks locally via Boat, lead runs boat host. No new dependencies. Node 24 built-ins and a small type-stripped launcher are enough. Include actionable usage in handoff.
DEFINITION OF DONE:
  - Implement a static-only handler. Allow only files verified at boot under the clean dist tree with no symlinks, hard links, sources, directory listing or environment. COOP, COEP, CSP with form-action none, no sniff, no-referrer. Restrict methods and hosts. Test common path errors and security headers. Serve .txt as text/plain with charset=utf-8. Verify /licenses/three.txt and /licenses/rapier.txt. Cache only immutable hashed assets, compress JS/HTML for production transport. Do not serve stale HTML.
  - Provide reproducible ops/serve.sh on Boat using a fresh staged read-only static root outside /home/user. Run under a nonprivileged distinct identity with a clean environment and no access to /home/user including .ssh or repo. sudo -n -u nobody works. No package installs at service start. Redeploy with new immutable build without modifying prior running assets. Provide exact start/stop commands compatible with boat exec --detach.
  - Use Playwright to probe the running server by target URL, verify COOP/COEP, real isolated worker round-trip, no page/CSP errors, timing, transport and screenshot from Chromium WebGPU (SwiftShader), Chrome and WebKit. Use the W2 probe for flags. Let the lead reuse the script on the public URL. Fail on false positives or unsupported loading screens. Test at least the built M0 scene. Only the lead publishes.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w10/host/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
