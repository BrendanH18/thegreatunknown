# W10 · M0 production host

Rebased onto A004 (0e1c1e0). Run in a clean Boat fork with the base
browsers and the sealed write key removed. The service stages the installed
Node 24 binary, three TypeScript files and verified static bytes under a new
`/tmp/tgu-host.*`. It runs as nobody with no environment, no new privileges,
and read permission confined by Node to the stage. It refuses a readable or
traversable builder home. The allowlist covers the built HTML and two hashed
M0 JS chunks plus the required A004 icon and notice set.
Extend the allowlist and probe together for later builds.

## Reproduce

Set `id` to the assigned fork and `sha` to the candidate. Run on the Pi.
Finish the Vite checks before binding the production server to port 4173.

```sh
boat exec "$id" --timeout 600 "cd ~/tgu && git fetch origin && git switch --detach $sha && sfw pnpm install --frozen-lockfile && pnpm run format:check && pnpm run lint && pnpm run test && pnpm run build && pnpm run test:e2e"
boat exec "$id" --detach 'cd ~/tgu && exec ./ops/serve.sh'
# Set pid to the returned processId. Wait for "Serving M0" in stdout.
boat exec "$id" --status "$pid"
boat exec "$id" --timeout 120 'cd ~/tgu && node tools/check-host.ts && node tests/host-https.ts'
# Lead only, after publication. Set url to the bare public HTTPS origin.
# Use a second Boat fork probe_id with the same build and browser setup.
boat exec "$probe_id" --timeout 120 "cd ~/tgu && node tools/check-host.ts '$url'"
boat exec "$id" --kill "$pid"
```

Rebuild in the checkout while the prior release is running. Stop it using
its own processId, then repeat the detached start and probes. This leaves a
brief gap. Each start stages fresh bytes and the handler serves an in-memory
snapshot. Keep the checkout stable during staging. The probe compares every
response body with the local build, so use the matching release for checks.

## Evidence and limits

Assigned fork bx_d89v6v74. Ignored Pi evidence in `artifacts/w10/host/`
includes checks, service isolation and shutdown logs, plus PNGs and timing
JSON under `loopback/` and `tls/`. Local runs passed Chromium 160 WebGPU
(SwiftShader), Chrome 151 and Linux WebKit 27.2 WebGL2. Three composited
samples per browser matched RGBA (2,18,50,255). The isolated worker changed
the page's shared word from 41 to 42. JSON includes compressed body sizes.
A deliberate release mismatch failed. Boat kill removed the stage and listener.

The probe fetches `/horizon.svg`, `/licenses/three.txt` and
`/licenses/rapier.txt` directly and checks the MIME types and bytes.
Both license responses were `text/plain; charset=utf-8`.

The loopback TLS 1.3 fixture uses a temporary self-signed certificate and
simulates the Boat Host header. The public CLI requires normal certificate
validation. Only the lead can verify the real proxy after review. No port
published. Software timings measure navigation to the ready status, with
no native GPU or Safari claim. Vite still warns about the 812 kB render chunk.
