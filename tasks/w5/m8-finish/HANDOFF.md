# W5 · Ringed world terminator

Branch `feat/w5/m8-finish` starts at `2757a7192dc9fb8e348e4d1ec111c96c0f136a6f`.
Runtime and browser regression end at `5e4f35d8d721e222ab16ad7b0f6c400df80a7350`.
The world shader, instrument, planet model and regression files match
the lead's integration `6ec15fc101e6fc7be72717fafa58512c0f411b3d`.
The checks below ran on the private W5 source.

## What changed

Screen derivatives of displaced positions shared slopes across pairs of
neighbouring fragments. This became visible at grazing incidence. The
replacement estimates the warped terrain gradient at each point with two
short steps along the unit sphere's tangent plane. The crater rims and
bowls use analytic derivatives, including the terrain distortion. The
surface normal comes from the radius and the projected gradient. Only
fragments touching the planet evaluate that relief. The existing albedo
filter, analytic sphere, stellar direction, two-way ring shadows, optical
depth, camera and exposure stay in place. No new pass or texture.

The Rogue planet's simulated altimeter shares this relief. Its optical
mode still has no direct light. The Eyeball world's ice and ocean skip
the rocky relief. The lazy worlds chunk grew from 4.98 to 5.16 kB gzip.

## Reproduction

In an ordinary flight with reduced motion on, choose Fly silent, Pause,
Flights → Observatory → Ringed world. At 1× inspect the rock below the
ring shadow on the right of the disc. Play motion, pause, zoom in and
reset. Try Eyeball world, then Rogue planet and Visible light. Close
the deck and resume. For the old appearance repeat on `2757a719`.

On Boat `bx_6j8bdc23` a detached clone of the existing read-only
`~/tgu` fetched the private source. From that clean checkout run

```sh
sfw pnpm install --frozen-lockfile
files="shaders/planet/anomaly.ts tests/m8-worlds"
sfw pnpm exec prettier --check $files
sfw pnpm exec eslint --max-warnings 0 $files
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec vitest run tests/m7-worlds src/planet/anomaly.test.ts
sfw pnpm exec vite build
OUT="$HOME/w5-fresh" sfw pnpm exec playwright test -c tests/m8-worlds/playwright.config.ts
```

Use a fresh output directory and leave `M7_PREVIEW` unset. The production
server runs on loopback. Evidence is in `/home/user/m8-finish`.
`after/checks.log` records the frozen install, formatting, scoped lint,
all three strict projects, nine focused tests and the build. Vite warned
about shared chunks over 500 kB. No dependency changes.

## Browser results

Both production journeys passed on Linux Chromium 160.0.8195.19 with
SwiftShader at DPR 1. Desktop WebGPU took 54.7 s and touch WebGL2 took
22.0 s. Each route exercises real playback on the two moving worlds,
zoom and reset, both rogue channels and resuming flight. The opening
compares equal model times. The later frames demonstrate motion and
do not assume matching clock times across separate runs.

The regression measures adjacent green-channel changes below the rings.
Divide the sum across horizontal pixel pairs by the sum within pairs.
The old pattern concentrated transitions at pair boundaries. A value
near one means neither phase dominates. A separate threshold requires
detail in the same region. These are native frames with no rescaling.

| View | Original ratio | Corrected ratio | Corrected after motion | Mean absolute step at opening, before → after |
| --- | ---: | ---: | ---: | ---: |
| 390 × 844 WebGL2 | 2.955 | 0.938 | 1.043 | 10.45 → 10.06 |
| 1280 × 800 WebGPU | 2.763 | 0.970 | 1.035 | 5.93 → 5.93 |

In the strips containing the rings, excluding the planet and its
antialiased margin, all 70,984 phone and 494,124 desktop pixels matched
at opening. The same strips matched across the Eyeball world and dark
rogue views. Simulated altimeter shading changed as expected.

`before/{gl,gpu}/` and `after/journey/*-{phone,desktop}/` hold the
original PNGs. The baseline used `before/before.mjs` with arguments
`<out> gl 390 844 reduce` or `<out> gpu 1280 800 reduce` from the built
base checkout. Run `python3 verify.py` from the evidence directory for
`measurement.log`. The 88 files listed in `SHA256SUMS` passed verification.
The manifest digest is
`f79acce178b73297795a386f2f8c986aa1ca1a65682e631ebf6be04231249334`.

## Earlier failures and limits

Prettier flagged one expression at `8efc7fa6`. The formatted `7edb83f6`
passed static checks but timed out capturing the phone ring. The browser
grew to several GB and Boat reported an out-of-memory kill. See `pin/gl.log`.
`pin/probe/` intercepted the shader source with a substitute fragment
output for diagnosis only. Its images are invalid for visual assessment.
Removing the GPU sample loop and using two direct tangent differences
resolved the failure. `tangent/` retains the preliminary smoke check.
The final routes use unmodified production output. These results do
not measure native GPU cost or certify physical Apple devices.

## Evidence and shutdown

The lead approved a single directory copy after a fresh minute with no
swap-out, one 1 KiB/s swap-in sample, mean I/O wait 5% and final load
1.64. The two unscaled originals in `artifacts/w5/m8-finish/` in the
main Pi checkout are `phone-before.png` (119,604 bytes) and
`phone-after.png` (119,985 bytes). At native size the repeated blocks
along the lower right edge have given way to irregular rock detail.
The thin dark divisions remain distinct. Desktop and motion originals
remain on Boat. I inspected the supplied desktop reference and measured
the new desktop frames on Boat. Visual sign-off remains with review.

Both working clones were clean. No browser, Node process or preview
listener remained. `boat stop bx_6j8bdc23 --exact` completed without force
on 16 December 2026 at 20:44:25.418 UTC. The stopped sandbox reports
completed snapshot generation 135, `d4fdd0a9-1dab-402f-bb05-5a5bc09bc064`,
verified at 20:44:25.380 UTC.
