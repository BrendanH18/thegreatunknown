# W6 · Ordinary flight and graphics retention

The original ordinary heap check **failed**. Keep the release gate open.
These are Linux Chrome 151.0.7922.108 software WebGL2 observations at
1280 × 800, High, scale 1. W1 and W8 own the separate 2560 × 1440 replay.
No native hardware, GPU timing, driver memory or WASM claim.

## Product change

Base `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`.
The only production change is `eda93f650dfb78105a6229e50165cb05f2413d4e`.
A paused backdrop could skip the visibility pass indefinitely after a
camera turn. Only a hidden preview scheduled a wake. The focused test
failed on the base with two hidden worlds including full Earth due at
5,100 ms. The viewport now remembers the earliest deadline of any hidden
detail or pending replacement. The next visibility pass checks the actual
view before releasing anything. It returns to idle and drops the deadline
on disposal. No changes to active flight, quality, interfaces or controls.

## Reproduce on the prepared Boat image

Use fresh output paths since Playwright clears them. The first browser
command is the short regression. Omit the Mesa environment variable to
exercise the slower SwiftShader path.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm run build
sfw pnpm exec eslint --max-warnings 0 src/render/viewport.ts tests/m8-endurance
sfw pnpm exec prettier --check src/render/viewport.ts tests/m8-endurance
sfw pnpm exec vitest run tests/m8-endurance src/render/{retention,retentionOwner,admission,surfacePass}.test.ts
export LIBGL_ALWAYS_SOFTWARE=1
sfw pnpm exec playwright test -c tests/m8-endurance --output ~/w6m8/short
ENDURANCE=1 sfw pnpm exec playwright test -c tests/m8-endurance --output ~/w6m8/long2
ENDURANCE=control sfw pnpm exec playwright test -c tests/m8-endurance --output ~/w6m8/control
```

The test starts a loopback production preview and opens the ordinary root
in a fresh profile. It checks the build SHA, flies silent at 1×, burns fuel
and surveys Earth. Each cycle repeats the survey request, checks the
existing record, switches to the cockpit and back, opens Flights →
Observatory, waits for the black hole and Sun to draw, then closes and
checks the resumed flight and debug overlay. The ordinary run warms one
cycle, then starts each measured cycle 12 s into its minute. The menu
pauses are part of elapsed play. No reload, forced collection or cache
clearing. Software graphics dropped simulation time.

Chrome DevTools Protocol `Runtime.getHeapUsage` gives used JS heap in the
page isolate. A Node monotonic timer requests one sample per wall second.
The test rejects missing or duplicate seconds. Both limits apply to the raw
per-minute minima. The last two must average at most 102% of the first two,
and the least-squares slope must be at most 0.2% of that baseline per minute.
No deduction for JIT, the driver or any other costs.

## Results and originals

All paths below are under `/home/user/w6m8` on `bx_b6jd96yv`. Each run has
its own log and, for browser runs, a nested `flight.json` with raw samples,
DOM, workers and graphics observations. No screenshots or evidence transfers.

- `red.log` preserves the base failure and `green.log` the 29 passing
  focused checks after the fix. `short1.log` preserves the first browser
  failure, a wrong survey message selector. The corrected SwiftShader
  short route took 69.3 s on the source pin. The frozen install succeeded
  with all 141 packages reused.
- `long1` at `a0747d86130b92dfaef1b34376a8727927871580`, SwiftShader,
  638.9 s total. All ten cycles completed. Six of 600 replies missed their
  second, with up to 1,691 ms latency. **Invalid for cadence.** Raw sequential
  groups of 60 rose from 14,812,304 to 16,410,448 B with a 205,361 B/min
  slope. The late samples remain in the original.
- `long2` at `d97f95d44601cb7fdb3de0431ec5e5c0045a79dc`, Mesa llvmpipe,
  612.0 s total. **Failed both limits** in 600.020 s with 600 valid seconds.
  Maximum response latency 214 ms. Baseline 15,662,468 B, end 16,858,572 B
  (+7.64%), slope +138,895 B/min (+0.887%/min). The ten minima in bytes
  were 15,463,512 / 15,861,424 / 16,214,156 / 16,028,028 / 16,207,040 /
  16,291,432 / 16,287,588 / 16,734,504 / 16,899,888 / 16,817,256.
  Backing storage minima fell from 15,135,140 to 14,932,377 B.
- Both ordinary runs returned to two live workers, one canvas, 270 connected
  elements, one 315,104,978 B scene and one live context each cycle. After
  each return the probe counted 110 buffers, 3 framebuffers, 2 renderbuffers,
  15 programs, 30 shaders, 14 textures and 20 vertex arrays. It counts explicit
  creates and deletes and clears residuals on context loss. All eleven extra
  sky workers stopped. At Mesa end Chrome counted 564 nodes and 320 listeners,
  down from transient peaks during the visits. No page errors.

## Diagnosis on the private integration

Production `622d15557721913c04584e4519c484633b4f9007` already contained
the viewport fix. Only the W6 tests were overlaid. The build including strict
types took 33.6 s, with the existing Vite chunk-size warning. The Mesa short
regression took 24.3 s with the d97f95d4 tests. The later test overlay at
`4223604e9515694ccc02749fd8b38df04d5bf520` passed strict Node types, scoped
lint, formatting and all 31 focused tests (`gates-control.log`).

Separate diagnostic runs used natural collection. `profile` contains a
five-cycle allocation sample on the original a0747d86 build. It did not
identify a single recurring stack that accounted for the growth. The
integration runs `weak` and `lean` used 13 actual visits each with weak
references to the dialogs, canvases, GL contexts and workers. Chrome V8
memory dumps used `deterministic: false`. The exact diagnostic scripts are
`weak.ts` and `lean.ts` beside the logs.

- In `weak`, all but the newest of the 13 sets had been collected at the
  final checkpoint. V8 code space grew from 3,432,960 to 4,733,056 B.
- In `lean`, a reusable DOM reader replaced repeated accessibility queries.
  All 13 sets and all 13 short-lived workers were collected, leaving two
  workers and zero detached V8 contexts. Old space changed from 8,653,304
  to 8,778,084 B. Code space rose from 3,488,256 to 4,504,448 B and trusted
  space from 2,265,028 to 2,633,612 B. New space fluctuated from under
  0.4 MB to over 11 MB. Compilation and temporary allocations contribute
  even with lighter instrumentation. These independent diagnostics cannot
  attribute every byte of the timed series. They do not establish a leak
  of the retired Observatory owners.

## Predeclared control

The final control uses the same integrated build and the exact 4223604e
test tree. Before any measured samples, it performs three complete visits
at 0, 30 and 60 s of a fixed 90 s warm-up following the burn and initial
survey. This includes both camera modes, Flights, Observatory on both
targets, the resumed HUD and telemetry. The one retained DOM reader
returns coordinates or a checked state, and Playwright sends trusted
mouse and keyboard events. The driver records only selected telemetry
and skips two intermediate menu checkpoints. Graphics accounting remains
enabled and the probe keeps a weak reference to each context. A remaining
reference can include objects awaiting collection. The same ten visits,
600 one-second bins and both limits follow. This comparison also includes
the integration changes since d97f95d4, so it cannot isolate driver cost.

The first control process received SIGTERM after two measured minutes.
`control.log` is the incomplete original. No samples were reused.
`control-full` starts from a fresh profile with the same command and
settings, using a different output path.

**Failed both heap limits.** Total 700.528 s. Measured 600.023 s, 600/600
valid seconds and maximum response latency 382 ms. Baseline 15,182,902 B,
end 15,906,260 B (+4.764%), slope +125,459 B/min (+0.826%/min). The raw
minima in bytes were 15,039,864 / 15,325,940 / 15,066,552 / 15,351,536 /
15,652,900 / 15,589,480 / 15,659,644 / 16,643,692 / 15,859,120 / 15,953,400.
Backing storage minima started at 14,936,779 B and ended at 14,935,389 B.

All 13 visits returned to the same live graphics counts, 315,104,978 B
in renderer telemetry, 270 connected elements and two workers. Each
immediate return saw two weakly reachable contexts including the flight
renderer. At the end only one remained. Chrome reported 551 nodes and
330 listeners at end after a checkpoint as high as 9,720 listeners.
No page errors. Flight ticks advanced from 3,493 at last warm return to
35,027 at last measured return while cumulative dropped seconds rose from
5.383 to 47.533. This was ten minutes of wall-clock play including pauses.

The paused-world issue has a direct failing regression and a fix. The
remaining heap trend is unresolved. Do not subtract code-space growth
from another run or infer a native pass from these observations. Worker
heaps, native allocations and any smaller retained objects remain unproven.

## Final branch check

On `4223604e9515694ccc02749fd8b38df04d5bf520` with a clean tree, the
strict production build passed in 30.452 s with the existing chunk-size
warning (`build-4223.log`). The Mesa short regression passed in 19.818 s
(`final-short`). The handoff commit changes documentation only.
