# W2 · Black hole telescope allocations

Base `2757a7192dc9fb8e348e4d1ec111c96c0f136a6f`.
Production `2d0e4c8cfcbb6c681255ee06419e2fd7be27f4dc`.
Tests `46a0c96b2949c3fa7cb8b586e6e6b008d3e76b60` on
`feat/w2/m8-finish` leave the production files identical. The lead and W6
received the production pin. Combined endurance belongs to the lead and W6.

## Storage and light

- Each sky build reuses one Uint32 offset and Float64 weight per possible
  footprint point. The inclusive four-sigma radius admits at most nine
  latitude rows. Each may need the full width, including at the poles.
  The star, row, longitude and RGB accumulation order stays unchanged.
  Only RGB needs Float32 scratch. The RGBA16F texture still has zero alpha.
  Both resolutions keep the conversion yield every 65,536 texels.
- Reported scratch includes both footprint arrays. Compact uses 6,402,048 B
  and detail uses 25,387,008 B, below the previous 8 and 32 MiB fields
  alone. Decoded texture and mip storage stay unchanged.
- The atlas fills one invocation-local 512 × 256 Float32 grid in seeded
  order, refilling only the active octave. Interpolation keeps the original
  rounding and clamping. Spectrum conversion writes directly into the
  owned half-float texture. No new cache, renderer owner or lifetime.
  No changes to the loader, transfer verification, shaders or budgets.

## Production flight diagnostic

One fresh process per revision on `bx_xssgn86s`, Chrome 151.0.7922.108,
Linux llvmpipe WebGL2, High, 1280 × 800. Each production root received
a burn and survey, a warm visit with the existing endurance controls,
15 seconds of coast and a second visit through cockpit, chase, Flights,
black hole, Sun and return. CDP sampled only that second cycle, at a
4,096-byte interval and stack depth 32, including objects collected by
either GC. Sum sample sizes for the total and count each matching frame
once per stack. Inclusive rows overlap.

| Sampled allocation (B) | Base | Production |
| --- | ---: | ---: |
| Entire second cycle | 134,318,776 | 81,974,456 |
| lensSky | 46,000,604 | 19,900,996 |
| createLens | 41,645,176 | 15,438,468 |
| Atlas within createLens | 27,206,364 | 11,353,280 |
| Spectrum within createLens | 13,883,740 | 3,262,680 |

Sampled allocation fell 39%. Both returned with three contexts opened,
two lost, two workers, 270 elements, 14 live textures and no errors.
The sampled cycle took 1.94 s on the base and 2.86 s on production.
One sample per revision cannot establish timing, retention or native
performance. The previous ten-minute heap failures remain open. No
acceptance thresholds or cadence changed.

## Verification and originals

Clean detached clones from the existing read-only checkout. On the
production pin, frozen install, scoped formatting and lint, 12 focused
tests and the full strict production build passed. The build took 28.9 s
with Vite's large chunk warning. On the test pin the frozen install,
scoped formatting and lint, strict Node types and 18 focused tests passed.
An early draft of the test needed Prettier formatting before commit.

The release station matched the original SHA-256 for the 8,281-star
sky, seeded atlas, half spectrum and deflection table. Flux, stored flux
and 257,822 underflows matched. Compact and detail fixtures also matched
across both polar caps, the seam and overlapping stars. The tests check
abort during conversion and exactly one disposal of each input texture.

Both ordinary eight-target tours passed on the production pin in 154.5 s,
35 recorded steps each with no errors. Chromium 160.0.8195.19 used
SwiftShader WebGPU at 1280 × 800 High and emulated touch WebGL2 at
390 × 844 Low, DPR 1. Both cancelled an acquisition, exercised pan,
zoom, dark sky and PNG export and returned to the same ship and save.
The reduced-motion phone PNG matched the hosted baseline byte for byte.
The desktop disc runs until Pause motion, so its two captures differ
and do not provide a frame-locked comparison. I inspected the supplied
baseline plates. All new originals stayed on Boat.

From the matching clone, set a fresh OUT for the tours. Omit the new
test directory and the M7 asset tests to reproduce the first 12 tests.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/planet/lens{,Sky}.ts tests/m8-optics
sfw pnpm exec eslint --max-warnings 0 src/planet/lens{,Sky}.ts tests/m8-optics
sfw pnpm exec vitest run src/planet/lens{,Sky}.test.ts tests/m7-hole tests/optical-transfer.test.ts tests/m8-optics tests/m7-assets.test.ts
sfw pnpm run build
OUT=~/optics-evidence/repeat sfw pnpm exec playwright test -c tests/m7-flight
LIBGL_ALWAYS_SOFTWARE=1 node ~/optics-evidence/visit.mjs ~/optics-evidence/repeat.json
```

Originals in `/home/user/optics-evidence` include both profiles, the
visit script, build and test logs, baseline input receipts and
`pin-tour/journey` captures and receipts. Both checksum lists verified,
including 49 tour files. Both clones and the original checkout were clean.
No browser, Node or test processes or listeners on 4176 or 4186 remained.
`boat stop bx_xssgn86s --exact` completed without force on 16 December
2026 at 20:47:36 UTC. Boat reported stopped and verified the completed
snapshot generation 3002 (`7c013d47-e09f-4395-b52c-afe02144a05c`).
