# W4 · M8 offline browser profile

Source under test is `08f1bebda1726e900e824c29a719d453284eed91` on
`feat/w4/m8-release`, based on `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`.
Adapted the private C1701 controls from `8d79e133`. No shipping code,
dependencies or paid controls changed. No hardware result or M8 gate
approval. Only the lead may run a supervised hardware session.

## Rebuild on the actual integration SHA

Use a clean, frozen Boat checkout with the preinstalled browser and system
libraries. Keep the SHA, external JSON receipt and independent verification
log on trusted Boat. Regenerate all three for any revision change.

```sh
set -euo pipefail
sha=$(git rev-parse HEAD)
prefix="$HOME/m8-$sha"
proof="$HOME/proof-$sha"
sfw pnpm install --frozen-lockfile
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec eslint tools/perf/hardware tools/perf/preflight tests/m8-hardware --max-warnings 0
sfw pnpm exec prettier --check tools/perf/hardware tools/perf/preflight tests/m8-hardware
sfw pnpm exec vitest run tests/perf src/render/uploads/earth.test.ts src/render/uploads/transfer.test.ts
sfw pnpm exec vite build
bash tools/perf/hardware/pack.sh "$prefix"
bash tools/perf/preflight/verify.sh "$prefix" "$proof"
```

The verifier runs Node controls, checks the external receipt and archive
with `python3 -IB tools/perf/preflight/archive.py "$prefix" "$sha"`, then
replays hardware mode on CPU, corruption controls and isolated software
runs. It adds the two cached SwiftShader files only to a separate temporary
extraction. A missing ICD must refuse hardware before launching Chromium.
A manifest refusal means a broken deployment.

## Staging contract

Only `$prefix.tar.gz` is the private operating payload. Independently pin
both SHA-256 values and lengths from `$prefix.json` before staging. A digest
binds the exact bytes to the trusted Boat copy. It does not authenticate an
unknown producer. Limit gzip to 256 MiB and unpacked regular files to
768 MiB. The receipt gives exact file and directory counts including
MANIFEST and the root directory, total file bytes and all top-level names.
Expect at most 512 unique ustar entries, regular files or directories, root
`.` and relative `./` paths with each segment matching
`[A-Za-z0-9_+-][A-Za-z0-9_.+-]*`. No links, special files or hidden names.

Check the archive digest before extraction. Use a fresh private directory
and keep transfer files, logs and results from earlier attempts outside.
Check the extracted MANIFEST digest against the separate pin before
executing anything. The runner rechecks every inventoried file and
rejects additional files. The single command from that directory is

```sh
bash run.sh hardware
```

Allow 175 seconds plus two seconds of kill grace, separate from transfer,
extraction, return and teardown. The lead controls all accounting and
lifecycle checks under ops/RUNPOD.md. Preserve the exit status and
`results-hardware/` even on failure. CHECKSUMS is at most 1 KiB, in
sha256sum format with two spaces and a relative `./` prefix. In order,
accept only summary.json, flight.json (each ≤1 MiB), orbit.png, burn.png,
hole.png (each ≤16 MiB). Only the summary and receipt are mandatory on a
refusal. Never execute returned files. Run from the trusted Boat checkout

```sh
node tools/perf/preflight/results.mjs "$dir" "$sha" hardware
```

Here `$dir` holds just the retrieved files. The verifier checks exact
receipts, flight samples, identity, sensors and decoded images. Require
both zero exits and inspect the originals. The optical result is separate
and may be incomplete even for a verified flight. A timeout may leave
only the last checkpoint. A corrupt manifest supplies no trusted SHA.

## Workload and limits

- The staged production inventory, MIME table and headers come from
  tools/host-build.ts and tools/server-policy.ts. Playwright fulfills
  the ordinary isolated root and its workers offline. The two-colour
  preflight uses a separate browser. The flight uses no server, test
  build or saved game. It does not benchmark network latency.
- Chromium tries ANGLE Vulkan and the surface-disabled variant for WebGPU,
  then separate WebGL2 browsers with WebGPU disabled. Each candidate
  needs two correctly composited colour surfaces. A blank WebGPU result
  like G007 stays visible and cannot disqualify an independently verified
  WebGL2 flight. A successful preflight alone proves no flight.
- Schema 2 records attempted devices and failures. Require one NVIDIA
  discrete Vulkan device, the real flight canvas, consistent CDP evidence,
  an advancing GPU process with control and card descriptors, trusted
  Space edges, falling fuel and rising utilization and memory during both
  burns. A single CDP 0:0 is unknown and allowed only for WebGL2 with
  independent unmasked NVIDIA ANGLE Vulkan and process proof. The 200 ms
  system sensor is shared, so attribution to individual draws is impossible.
  At least four idle readings must span 500 ms. Each burn needs two
  readings at least 150 ms apart exceeding both idle maxima. A sample
  gap over one second or an inaccessible GPU process can cause a refusal
  on real hardware. A clean WebGPU preflight selects that backend for
  flight. A failed flight stays failed without a silent backend retry.
- Fresh desktop High uses 2560 × 1440, DPR 1. The software controls use
  960 × 600. Keep the navigation-relative flight-ready mark. The first
  burn begins after 12 active frames and may overlap streaming.
  Require ordered row coverage for the five Earth maps, both bakes
  and HYG requests. The warm burn follows the
  final 8192 lights rows. Capture coast and an additional ignition after
  timing. Flights → Observatory opens Black hole. Record both optical
  requests, ready canvas, real draw events and a separate screenshot.
  Hardware measures 120 active and 90 coasting callbacks per burn, then
  60 optical draws. Software uses 14, 10 and 8 respectively to exercise
  the protocol within the time limit. Neither route certifies art quality.
- Frame gaps use page RAF timestamps. Input-to-HUD delays exclude
  presentation. The external observer brackets drawing callbacks without
  activating the device lab. WebGPU stamps up to 32 actual passes per
  callback and resolves asynchronously outside the submission count.
  WebGL2 uses exclusive EXT elapsed queries. Raw source indices refer to
  flight.json times. GPU duration is descriptive nearest-rank p95 over
  available samples, null on disjoint, failed or absent timing. Missing
  observations include outstanding queries at the end. No inferred GPU
  durations or validity claims for Apple, integrated GPUs, terrain,
  long-run memory, wire bytes or the three sustained device passes.

## Origin and reproducibility

Private operating tools come from the assigned Ubuntu 24.04 amd64 Boat
image. Node 24.22.1 is the image's selected runtime. Playwright Core
1.66.0 comes from the frozen pnpm 10.34.5 installation. Use the matching
cached Chrome for Testing 160.0.8195.19, revision 1259. The copied Core
runtime retains LICENSE, NOTICE and third-party notices. Chrome retains
ABOUT. Production Three 0.187.0 and public assets retain their release
credits. The operating tools are for private profiling only. Do not
publish the archive or serve any part of its toolchain.

The bundled loader and browser support libraries come from the standard
Ubuntu x86_64 library directory. The probe builds from vulkan.c using
the image C compiler. Each exact binary digest is in MANIFEST. The
observed ELF version floor is GLIBC_2.38. Prefer the same compatible
Linux environment as G007. Supply one NVIDIA graphics-capable Vulkan
driver through the host EGL or GLX library and utility mounts, with access
to the GPU process descriptors. No drivers, SwiftShader, software ICD,
package manager, project sources, source maps, Git history, credentials
or player profiles are staged. This task used no new browser, OS package
or non-registry download.

On the tested W4 revision the archive had 185 regular files, 12 directories,
252,878,036 compressed bytes and 549,761,215 extracted file bytes.
MANIFEST was 16,736 bytes. Do not reuse these digests for the combined build.

```text
9fbdf4b1c8f16bc11aa88993b69c9d4ec1e507e4c0de1ce1c14e2cbf57f27420  pack.tar.gz
40958e93ac890d38c478fcd6ea5d19409801cae48da67edd871d92c8bb8aa520  MANIFEST
```

## Controls and originals on bx_pqvkznck

Originals remain on this Boat only, under `/home/user/w4/`. The W4
directory is `08f1bebd/`. See checks.log, typecheck.log, lint.log,
format.log, regressions.log, build.log, unit.log, pack.log, pack.json,
verify.log and out/results-*/. The initial frozen install is in
`/home/user/w4/install.log`. Each completed software route retains
unscaled PNGs, flight.json, summary.json and CHECKSUMS. No files were
retrieved to the Pi. Rebuild on the actual release before hardware work.

- The first push hit GitHub email privacy and was retried using the
  account's no-reply address. The initial test on `43a3b5a1` exposed
  one stale expectation for two additional GL attempts. See unit.log.
- `dd99bdc4` refused at trace after real fuel readings 18000, 17903 and
  17801 kg. The old test assumed three single uploads. The current game
  also fetches both preview maps and splits transfers over multiple
  frames. Its trace and diagnostic screenshot are retained. `2aa2cb54`
  passed both software routes with the ordered row checks.
- `4630d7c6` retained the first timestamp trace but failed while summarizing
  it because of a stale variable name. Corrected this and the missing
  Buffer import. `8e4e5582` independently verified both software routes.
  The final verifier also rejected five modified copies of its GL result
  with fresh checksums, covering duplicate images, fuel, visibility, SHA
  and relabelling as hardware. See tamper.log.
- The final three TypeScript checks took 21.1 s, scoped lint and format
  1.8 s, 25 Vitest regressions 2.1 s, Vite production build 1.5 s,
  24 focused Node controls 0.14 s and the pack 10.4 s. Vite warned about
  the existing large render chunk. Hardware mode refused missing-icd with
  no samples, no browser attempt and no GPU duration.
- The full W4 verification took 142.924 s. SwiftShader WebGPU took 69 s,
  ready at 1284 ms and fuel 18000 → 17917 → 17832 kg. It returned
  149/153 timestamp observations. SwiftShader WebGL2 took 53 s, ready at
  1312 ms and fuel 18000 → 17876 → 17775 kg with 89/91 observations.
  Each route produced eight Black hole draws and three PNGs. Both
  remained `verified: false`.

## Combined candidate

Repeated the frozen install (0.655 s), production build (1.579 s),
24 controls, pack (11.410 s) and verification on the lead's combined
`5c6d10999d3435725af624944717e513715088df`. See `/home/user/w4/5c6d1099/`
for logs, receipt, archive, manifest and originals. No W4 source changed.
The archive check counted 188 files, 12 directories, 549,780,995 extracted
file bytes, 252,886,107 compressed bytes and 17,049 bytes of MANIFEST.

```text
2b97cc078978e191df1c6fe330296491c588732a549918380b9c23323f8c6f01  pack.tar.gz
b2ef011d2db08ea8bd5bbf67d33e74b627eecc73e32c0f02e00abaf06146bc10  MANIFEST
```

The combined verifier passed in 142.785 s including refusal controls,
isolated software routes, checksum validation and both independent
result checks. Hardware mode refused missing-icd before any browser or
counter readings. Both software routes retained all three originals and
the eight optical draws, about 1.2 MiB per route. Each reported
`verified: false`. Missing observations remain missing.

| SwiftShader route | Wall s | Flight-ready ms | Fuel kg | Timed callbacks |
| --- | ---: | ---: | --- | ---: |
| WebGPU | 71 | 1189 | 18000 → 17917 → 17839 | 146/150 |
| WebGL2 | 52 | 1318 | 18000 → 17876 → 17786 | 88/91 |

The timed callbacks are observer coverage. These CPU controls provide
no evidence of native performance, NVIDIA compatibility or completion
of a hardware gate. No provider, GPU, hosting or transfers were used.

Boat was clean at the combined candidate. The exact stop completed at
19:41:41 UTC on 16 December 2026. Latest snapshot
`59f7f64f-cf55-4205-93b7-4501ccd4f619` completed and verified at
19:41:41.601 UTC. Boat reported stopped without a forced stop.
