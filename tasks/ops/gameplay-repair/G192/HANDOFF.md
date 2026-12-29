# G192 · Landing after a partially flown survey burn

Base `4daa312f`, product through `d4f5f1c1`, tests and formatting through
`2cda3309`. All checks used Boat `bx_wy9jm4vx` with the supplied dependencies.
The sandbox returned 404 after deletion.

## Why the cue changed

Local Approach checks the 80 m/s drift limit on every tick. Starting just
below that limit can still lose the assist as the ship descends. The survey
now recommends Rate → Zero rates until ground-relative drift reaches
75 m/s. The 5 m/s margin affects advice only. Manual flight, the controller,
fuel costs, the warp limits and the first reading stay under the same rules.

The mission reads all three Rate targets and active local Approach. Neither
a tiny positive vertical speed during braking nor crossing 45° now replaces
the next control. Approach keeps its own instructions if drift increases
again. A clear orbit and a slow hover can still offer the scan. The deck
offers 4× when the Rate pace control is available and still at 1×.

## Flight evidence

Temporary Boat probes used the journey helpers from the unchanged
`tests/surfaceSurvey.test.ts`. Each stock flight took the first reading,
resumed it, executed the offered course and interrupted it at the fraction
of planned burn duration shown below. The pilot coasted at 100× to the
automatic 1× limit, waited five seconds, tried Approach early, then chose
zero Rate targets and Pace 4×. At 75 m/s the pilot chose Approach and
advanced its pace to 16×. Times below are simulated seconds after the
return to 1×. The last column records the first clear hover.

| Moon and abort | Initial drift | Handover time | Angle then | Peak drift on Approach | Hover time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Enceladus 50% | 94.18 m/s | 823 s | 38.7° | 75.72 m/s | 2,287 s |
| Mimas 75% | 85.14 m/s | 1,349 s | 46.1° | 75.30 m/s | 4,209 s |
| Mimas 93% | 104.28 m/s | 4,848 s | 171.3° | 76.60 m/s | 7,930 s |

All three reached an 8 m hover. The first two offered Scan at 1×.
The late Mimas flight ended 4 m below mean radius over a depression,
so the mission called for a +10 m/s Rate climb to clear the scan floor.
These probes stopped at hover. G193 owns the integrated regression.

## Desktop and phone checks

Chromium rendered the actual deck with controlled readings at 320 × 480,
375 × 667 and 1300 × 780. After Rate, the centres of Zero rates and Pace
were in view. At handover Auto was in view. These small phone captures
use an isolated panel. G194 checks the full flight and touch controls.

[Refusal in Auto](g192-320-refusal.png) · [Slowing](g192-320-rate.png) ·
[Handover](g192-320-handover.png)

All 221 tests in the following command passed. All three TypeScript
projects, ESLint with zero warnings and Prettier passed on the tested
source. The lint and formatting checks covered the changed TypeScript.

```sh
pnpm run typecheck
pnpm exec vitest run src/flight/actions.test.ts src/ship/landingPilot.test.ts \
  src/game/missionBrief.test.ts tests/landingRefusal.test.ts \
  tests/orbitalApproach.test.ts src/ui/landingRisk.test.ts \
  tests/surfaceSurvey.test.ts --maxWorkers 3
```

Rate can spend many simulated minutes braking. It still consumes fuel,
and its initial turn can increase drift. The margin is based on these
flights. It cannot guarantee recovery from an arbitrary trajectory, a
late command or a depleted tank.
