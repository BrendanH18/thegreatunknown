# W6 · Review a Moon course in Orbit

Game base `4cc0372a387503c111174bea3b03befe1a33c7eb`. Card and interface
from `2089117b3aea38a8b87ca51b7433fb8ce00bb517`. The UI uses W4's
`lunarPlan(session)` at `c255d6de688987b666d9d0a9cac39cc2d7a3606d`.
The first usable UI was `32ab6e29`. Source and tests are at
`49d408eedf8c950e519348c5cc6fa2dfb6b18032` on `feat/w6/m6-release`.
Only the editor, its styles and the standalone pilot tests changed here.

## Pilot route

On fresh Sol, skip the optional lesson, scan Earth and collect dust.
Select target → Moon → Maps → Orbit. Wait for **Forecast ready** and
open **Moon course**. Review the stock assumptions, absolute TDB epoch
and three velocity components. **Fill draft** writes the normal inputs.
Edit the numbers, choose **Reset** or close to discard. A manual edit or
existing node blocks another fill.

Choose **Add burn** and check that the preview covers the node. Return
to flight and warp. When warp drops for the burn, reopen Orbit within
10 seconds and choose **Execute next burn**. Repeat after cutoff for
the correction. Warp through the approach alert until Moon is primary.
Check the unbound orbit before braking, the bound orbit after braking
and the new low point after lowering. Coast toward periapsis and reduce
warp in time to scan within 1,000 km and collect within 500 km.

The disclosure checks the next paused HUD update after a fill request.
It recomputes the offer and compares all four values with the reviewed
copy, retaining no borrowed flight, forecast or planner. The same input
writer as manual node selection subtracts the full reference, including
fractional seconds. Only the existing controls commit, forecast and arm.
The engine charges thrust and steering.

## Reproduction

Use a detached integrated checkout on Boat with a fresh output directory.
The three Playwright projects use the ordinary production entry. The
WebKit flight selects Low and 0.5 render scale in Settings, keeps the
native clock throughout, and uses the normal Save and Export buttons.
Desktop and phone test keyboard and touch on Chromium. These were Linux
software WebGL2 runs on localhost. Physical Apple hardware, native GPU
performance, release suites, hosting and independent review are outside
these checks.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/ui/orbit.ts src/ui/lunarDraft.ts src/ui/orbit.css tests/m6-moon
sfw pnpm exec eslint src/ui/orbit.ts src/ui/lunarDraft.ts tests/m6-moon --max-warnings 0
pnpm run build
sfw pnpm exec vitest run --no-file-parallelism tests/m6-lunar-plan src/ui/orbitPlan.test.ts src/ui/readings.test.ts src/game/tutorial.test.ts src/game/guide.test.ts src/flight/actions.test.ts
cfg=tests/m6-moon/playwright.config.ts
out=$(mktemp -d "$HOME/m6-moon.XXXXXXXX")
sfw pnpm exec playwright test -c "$cfg" --project=desktop --project=phone --output="$out/drafts"
sfw pnpm exec playwright test -c "$cfg" --project=flight --output="$out/flight"
```

## First failures and recovery

The first build of `e3a75047` with `b6ea39bc` caught the wider DOM type
of `hidden`. The explicit boolean in `32ab6e29` passed build and scoped
lint. The combined `95c80583` build caught a separate disclosure type
error in survey guidance. That owner fixed it before `b43ce369`.
The first live flight used this corrected build with the standalone
pilot from `40ed41c1`. It paid for all four burns, scanned at 755 km,
refused collection at 754.8 km, collected at 375.9 km and refused a
repeat. An exact comparison of the displayed apoapsis then failed
before export. It had changed from 8,080 to 8,079 km on the approach.
The revised check allows one displayed kilometre on the coast and
independently checks both radii against the exported position and
velocity. See `flight-1.log` and `evidence/flight-1/`.

Desktop and touch both passed on `2887f44b`, but WebKit exposed a
clipped time field. The 17-character correction needed 152 px while
the compact input offered 87. `32445841` gives this field more space
when a Moon course is present. The same value fit in all three sizes
on `0a0a98af` with that patch, including 170 px in the compact editor.
See `evidence/layout-1/` and `evidence/layout-2/`.

## Integration checks

Evidence remains under `/home/user/m6-w6/` on `bx_mxp8n42m`. The final
pilot build was `04a73ba5599ec3b09f22bfd434ae99640a7508e5`, including
`32445841`. The only subsequent test change at `49d408ee` wraps a
locator over three lines for Prettier. The frozen install, strict
production build, scoped ESLint and 54 tests across six files passed
on the pilot build. Vite warned about the large renderer chunk.
The final formatting and lint checks included the wrapped pilot via
standard input. See `install-04a7.log`, `build-04a7.log`, `lint-04a7.log`,
`unit-04a7.log` and `format-49d4.log`.

For the WebKit flight, 900 × 600 at DPR 1, Orbit paused first at
21,074,225.916666668 s TDB. The initial draft used 5,604.083333332092 s.
After the first cutoff the correction used 53,890.40669440478 s.
Both restored the exact intended epochs. Two approach drops followed
the correction. The first stopped in the Earth frame and the second
in the Moon frame. Braking changed an unbound approach into a bound
orbit with displayed radii of 6,779 and 8,080 km.

| Stage | TDB seconds | Prograde / normal / radial (m/s) | Finite burn (s) | Fuel after (HUD kg) |
| --- | ---: | --- | ---: | ---: |
| Depart Earth | 21079830 | 3128 / 0 / 0 | 224.1 | 5813 |
| Correct approach | 21133820 | −223 / 721 / 85 | 34.3 | 3942 |
| Brake at Moon | 21377100 | −600 / 0 / 0 | 23.2 | 2675 |
| Lower periapsis | 21405655 | −250 / 0 / 0 | 8.8 | 2194 |

All four T+ inputs fit, each forecast covered its node, and each
automatic warp drop left at least 39.6 s to ignition at arming. The
HUD reported 0.000 m/s remaining on all four cutoffs. The second live
flight scanned at 750.3 km and refused collection at 750.2 km. Dust at
374.6 km brought the journal to 10 data and 4 resources. A repeat was
refused and the course disappeared. The Save and Export path retained
the Moon frame and target, both samples, no nodes and 2,194.433934 kg.
The exported state gave −484,754.64 J/kg and a periapsis altitude of
297.164 km above the mean radius. See `flight-2.log` and the original
captures, `flight.jsonl` and `sample.json` under `evidence/flight-2/`.
The standalone flight passed in 8.7 minutes. The capture and lowering
epochs reflect this flight. They can vary with the actual coast.

Chromium passed both projects in 1.9 minutes, including keyboard and
pointer at 1280 × 800 and emulated touch at 390 × 844 and 844 × 390.
The tests left the lesson offer in place, verified the unrelated Earth
case, protected an edited draft, reset and closed without committing,
then added a burn and verified that even **+ New** did not offer a
replacement. **Clear all burns** restored the original suggestion.
The target stayed on Moon, fuel stayed at 18,000 kg, guidance remained
off and the editor had no horizontal overflow at the captured stages.
See `draft-2.log` and `evidence/draft-2/`. The tests used default
settings at scale 1 with the compact Low policy on the phone.

## Evidence

The selected `packet/` contains 15 original PNGs at DPR 1, desktop
and touch logs, the WebKit event log and exported save, a receipt and
SHA-256 sums. The receipt independently checks the orbit using specific
angular momentum. The full log, intermediate screenshots, first errors
and reruns stay on Boat.

The single approved transfer at 18:11:13 UTC on 16 December 2026 wrote
21 files to `/home/pi/code/thegreatunknown/artifacts/w6/m6-release/`.
Boat verified the checksums, and both ends measured 2,096,377 bytes.
The preceding 61 s had unchanged kernel swap-out, peak one-minute
load 0.69 and mean I/O wait 2.36%. The transfer slot was released.

The native gallery shows the full time fields and the normal chart,
lesson and course together. Small displays need vertical scrolling
for the controls below the draft. The landscape shot has been scrolled
to **Fill draft**. The survey shots show the range refusal and reward
on the actual HUD. During collection the ship is framed against dark
sky and the Moon is outside the camera's field of view.

`boat stop bx_mxp8n42m --exact` completed unforced at 18:12:01.074 UTC.
`boat info bx_mxp8n42m` confirmed the stopped state and verified the
snapshot at 18:12:01.034 UTC. `boat snapshot latest bx_mxp8n42m`
confirmed generation 2812, `62dbdd6c-857b-4abc-a3a6-9e3ee669ca5d`,
completed.
