# W7 · Low phone uploads and the Survey 07 finish

The assignment is in `f589a803`. Private branch `feat/w7/m8-finish`
starts at `2757a7192dc9fb8e348e4d1ec111c96c0f136a6f`. The lead approved
the prospective measurement in admission, the panel geometry and the
indexed UV regression. The last game change is
`c6bf1969af7d24590b7f1fc947658cb4dec789f3`. New test coverage is final
at `ac9bdceb39e5b10beeaf8ae28feddd978ce034ac`.

## What changed

The first full-size cockpit could coincide with the first 524,380-byte
star field submission. The 424,576-byte cabin, 147,456-byte Low instrument
face and 2,100 other scene bytes brought that draw to **1,098,512 bytes**.
The 1,048,576-byte cap and the 65,536-byte staging margin are unchanged.

After calculating flat normals, seams, materials, UVs and plate layers,
the panel builder now shares numerically equal corners among the last 12
unique vertices. The scene walk counts each real attribute and index.
The same paced draw now costs **969,640 bytes**. The cabin including glass
and instruments uses 295,704 geometry bytes. Trim also fits a late first
chase draw even when the hidden preparation canvas used the distant hull.

| Batch | Triangles | Original bytes | Indexed bytes | Index bytes included |
| --- | ---: | ---: | ---: | ---: |
| Body | 4,772 | 973,488 | 836,200 | 28,632 |
| Trim | 5,128 | 1,046,112 | 870,840 | 30,768 |
| Surround | 1,164 | 237,456 | 165,288 | 6,984 |
| Housing | 908 | 185,232 | 128,528 | 5,448 |

On Boat, `corners.mjs` expanded the four batches against the original
`dressPanels` at the base commit. All 610,572 components compared equal
using strict numeric equality. Signed zero differed in 3,140 components.
Triangle order, all nonzero values, UV discontinuities and material IDs
are preserved. See `corners.log`.

After a single verified fetch, the atlas trials the prospective image
against the full scene. A temporary identity charges it once across
shared materials. The scan clears that identity in finally. The primer,
its source and upload version stay unchanged until acceptance. Only an
upload denial keeps the pixels pending. The existing paused redraw
path retries on the next draw. After 16 refused draws, a permanent
storage refusal, a failed trial or corrupt pixels the primer remains
and redraw requests end. Disposal cancels the fetch, drops pending
pixels and prevents a late commit. No timers or polling were added.

## Evidence

All originals remain on `bx_9z8rkn32` in `/home/user/m8-w7-finish`.
The clean detached clone in `flight/` used the read-only origin of
`~/tgu`. Each tested revision used a frozen install. Tests served one
loopback preview at a time in a private network namespace.

- Base `2757a719` reproduced one miss at 1,098,512 bytes in both unheld
  and blocked-bake 390×844 DPR 2 runs. See `baseline.mjs`, `baseline.log`,
  `unheld.txt` and `blocked.txt`. The first unheld run happened to adopt
  the bake. The review's intermittent fallback is covered deterministically
  with real upload pressure in the new ledger and viewport tests.
- Game pin `c6bf1969` passed scoped formatting and lint, 44 focused
  tests, three strict type projects and the production build in
  `check-source.log`. The same two opening probes peaked at 870,840 bytes
  with zero misses (`source.log`, `source-*.txt`). WebGL2 desktop
  1440×900 and phone 390×844 DPR 2 loaded the atlas after pause, burned,
  switched to cockpit and captured a photograph. Desktop corruption
  kept a responsive ship. Three passed in 83.677 s, one desktop-only
  case skipped on phone (`source-browser/`, `source-browser.log`).
- Test draft `8000dc9c` passed eight new cases and Node types. The
  formatting comparison found line wrapping, corrected at `ac9bdceb`.
  That revision passed scoped formatting and lint, 52 focused tests,
  strict types and production build (`check-final.log`). The build
  retained Vite's existing warning about the large render chunk.
- All three Low phone cases passed on `ac9bdceb` in 77.214 s.
  `phone-first/` has the original images and chase, cockpit and
  replacement telemetry with actual WebGL2 array writes appended.
  The paced case delayed the star catalogue by 3.5 seconds, retained
  7,152 stars and showed two upload denials with Moon the last denied
  body. These global denials do not identify the atlas. No upload
  misses or storage overruns occurred. The original accounting reports
  cold startup separately (2,564,152 bytes on the paced opening).

| Low phone path | Peak upload bytes | Per-flight array writes in bytes | Finish |
| --- | ---: | --- | --- |
| Unheld | 870,840 | 8,192 then 524,288 | baked |
| Paced | 969,640 | 8,192 then 524,288 | baked |
| New Sandbox flight, seed 42 | 983,040 | 8,192 then 524,288 | baked |
| Forged 524,320-byte asset | 870,840 | 8,192 only | fallback |

## Replay

On the private test pin, run from the repository root on Boat.

```bash
out=$(mktemp -d)
loopback() { unshare -Urn -- sh -c 'ip link set lo up && exec "$@"' -- "$@"; }
sfw pnpm install --frozen-lockfile
files=(src/render/{admission,craftAtlas,craftPanels,viewport}.ts tests/m7-craft/atlas.test.ts tests/m8-craft)
sfw pnpm exec prettier --check "${files[@]}"
sfw pnpm exec eslint --max-warnings 0 "${files[@]}"
sfw pnpm exec vitest run tests/m7-craft tests/m8-craft src/render/{admission,vehicle,cockpit,viewport,retention,surfacePass}.test.ts --maxWorkers=2
sfw pnpm run build
loopback sfw pnpm exec playwright test --config tests/m8-craft/playwright.config.ts --output "$out/phone"
loopback sfw pnpm exec playwright test --config tests/m7-craft/playwright.config.ts --output "$out/flight" --project phone --project desktop --grep "live ship|bad atlas"
```

## Combined release and limits

The lead's combined `6ec15fc101e6fc7be72717fafa58512c0f411b3d`
passed a fresh frozen install, strict types and production build
(`combined-install.log`, `combined-build.log`). On that build, repeat
the last browser command with `--project webgpu -g "live ship|Low shows"`
in place of the project and grep arguments. Both 960×600 software WebGPU
tests passed in 31.135 s (`combined-gpu.log`, `combined-gpu/`). The
paused capture and Low eclipse both recorded baked, zero upload misses
and no storage overrun. The Low peak was 950,272 bytes.

These are Linux software renderer and emulated touch checks. The Low
budget is the existing scene ledger. The array write observation is
specific to the WebGL2 path. No hardware timing or device certification
is implied. The 24 PNGs stayed on Boat at the lead's request. Visual
sign-off remains with the release review. The checkout was clean at the
combined pin with no browser or test processes left.
