# I111 · Orbital flight

This review starts at f6d9bfb, the last approved foundation. Review the
whole branch, including the selection of inputs, the glue and the effect
of omissions. The branch deliberately has no merge parent from staging.
The public route now flies in the Solar System. It starts unpowered at
400 km in Earth orbit. See README.md for the controls and three-burn
lunar route. The host, self-test and local device export remain on the
foundation. No player saves, jump requests, contact runtime, Rapier binary,
terrain streaming, weather demo or experimental anti-aliasing are enabled.
The GPU runbook and execution boundary use A023. There is no service API
or provider credential in the game.

## Checking the assembly

Use the full private clone and fetch origin so the cited objects exist.
From the repository root in a clean detached checkout of `b0bceae`, run
`python3 -IB tasks/ops/first-flight/verify.py`. The script checks the
base, all 279 mapped paths in sources.tsv, source revisions and corresponding
Git object IDs. It rejects deletions, unexpected paths and altered inputs.
It prints the remaining paths for independent review. The list establishes
byte identity. The verdicts are in reviews/LOG.md and the integration
needs its own verdict before release.

- Compare src/flight/view.ts against I116 3cf1cc6 and the I108 R3 delta
  865d8f3..6617058. The plume preview shares the first hidden submission.
  The two remaining draws use the actual ship. The orbital renderer has no
  terrain input, so the unused jobs argument is absent and a request for a
  terrain worker fails explicitly. Star jobs retain their module worker.
- Review the C108-R2 and C408-R2 paths in the manifest explicitly. These
  are the pre-atlas menu, HUD and chart fixture. The Round 2 objections
  were test time limits inherited by the orbit chart. C108 R3 3749416
  supplies the exercised half-scale 3D touch and gamepad tests. The HUD
  remains full size. C408 R3 f0cc24c added verification on that revision.
  Do not import the unrelated atlas and target-framing work from their bases.
- C1205 removes the polar arc. C1210 tightens the precision check. Both
  directions at each near-pole altitude must have zero classified hits.
  Historical inspection is explicitly selected and is outside this gate.

## Reproduce on Boat

Before a repeat preserve previous probe-site and evidence folders. Use
`sfw pnpm install --frozen-lockfile` then `pnpm run` for each of
`format:check`, `lint`, `test`, `build` and `test:e2e`. Run these additional
checks serially with the built site. Use fresh output directories.

```sh
python3 -IB tasks/ops/first-flight/verify.py
python3 -IB src/physics/oracle.py
CORRECTION_SWEEP=1 pnpm exec vitest run tools/flight/correction.test.ts
node tools/precision/probe.mjs
node tools/precision/summary.mjs
node --test tests/precision/strict.test.mjs
node src/render/probe.mjs
node tests/host-https.ts --local
TGU_SCREEN_MATRIX=1 pnpm exec playwright test -c tests/e2e/screen-fit.config.ts
pnpm exec playwright test -c tools/perf/warm.config.ts
pnpm exec playwright test -c tools/perf/warm-response.config.ts
pnpm exec playwright test -c tests/lunar/flight.config.ts --reporter=list
pnpm exec playwright test -c tools/perf/flight.config.ts
node tools/perf/warm-check.mjs
```

Evidence is under ignored artifacts/ops/first-flight/ on the Pi. Preserve
the earlier first-flight-2/ rehearsal at 5e420f5. The latter passed 578
unit tests with the separate sweep skipped, 90 browser tests, 18 display
cases, two loss cases, five command checks, four lunar checks and eight
profile cases. Each browser flight kept 2,675 kg through capture and a
further orbit. Inspect the departure plan, capture, cutoff and return,
cockpit, day limb and near-ground views. Confirm the SHA before using any
numbers. The modified strict checker needs its new suite on the final SHA.

## Interpretation

The two lunar pilots use keyboard and menu actions. The long trajectories
use scheduled animation timestamps and stop at decisions. The separate
live-clock Abort check covers normal input and interpolation. An earlier
independent Chromium flight with ten seconds of hesitation succeeded.
Waiting 25 seconds lost burn two. Avoid implying an unlimited window.
The return orbit is a two-body coast at high warp. It establishes playability
in that model. The 199-case oracle, correction sweep and full numerical
steps are separate evidence. The velocity prediction uses instant changes,
while the ship rotates and consumes propellant over a finite burn.

- The precision route is a controlled camera excursion and a coast. It
  does not establish that a landing or a continuous player ascent works.
  The independent contrast check is local to a small near-ground patch.
- On software WebGPU the rehearsal's clean opening gap was 1,117 ms. Sound
  activation can stall Linux WebKit. The first frame and first command need
  separate measurements. An earlier reviewer saw timing failures in three
  manual profile cases in the same loaded suite on the base and candidate.
  Retain failures and distinguish isolated reruns. No synthetic GPU time,
  software timing or Linux WebKit result qualifies as an Apple result.
- Numeric boundary steps have exceeded 3 ms. Tidal error at Io is substantial
  on fast rails. A smooth Moon can appear before detail arrives. Horizon
  rounding can overshoot by half a second. Fine edges can shimmer without
  multisampling. Full scenes, real GPUs and native Apple devices remain
  release work. Do not infer visual, performance or milestone signoff from
  this change review.
