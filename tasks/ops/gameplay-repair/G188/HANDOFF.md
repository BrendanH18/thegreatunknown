# G188 · A clear patch as the fuel warning appears

I recommend keeping a **visible, pending Zero rates** command while the
patch stays clear and the ship can still afford drift, descent and two
three-second taps. If the pilot first sees clear ground under low fuel,
allow Settle to brake and descend together. The lead's `9606fd4a` landed
**1,514 of 1,975 distinct flights** against **1,512** on `5586b9e8`.
Four recovered and two were lost. The extra stop costs fuel. Among the
221 flights that landed on both builds with different tap sequences, the
median extra consumption was 5.54 kg. None went from a fuelled landing
to a dry landing. These selected routes do not estimate player odds.

## Replaying Mercury

From [G182's k = 389](../G182/HANDOFF.md#mercury-loss) at 8 m, choose
East −1 m/s at 2.1 s. With 40 s of hover fuel the footprint cleared at
7.6 s. The old warning replaced the stop at 8.2 s. Settle at 10.2 s
carried the ship back onto the slope at 13.8 s. It crashed with 56.46 kg.
Keeping the stop allowed Zero rates at 9.6 s and Settle at 11.7 s.
The ship landed with 49.86 kg.

With **32 s** of fuel, a fresh stop at the first clear reading would expire
before the tap. Settle at 9.6 s landed with 22.68 kg. With **27 s**, the
same tap landed dry. The [regression](../../../../tests/driftDecision.test.ts)
also flies east from clear Mercury k = 1 with 33 s of fuel. A pilot who
ignores the stop until the two-tap reserve runs out can still take three
seconds to choose Settle. At 10.8 s the remaining margin was 5.92 s.
Settle at 13.8 s landed with 12.05 kg.

## Matched comparisons

The middle columns count supported landings if every qualifying low-fuel
traverse over clear ground above 5 m uses Zero rates once the stated
margin is available. These were temporary pilot choices on `5586b9e8`.
Margin in seconds is (remaining Δv − measured drift) / gravity − gap / 0.5.
The last column uses the lead's actual panel. Parentheses show gains and
losses against the baseline.

| Set | Baseline | 6 s | 8 s | 9 s | 11 s | Pending stop |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| G182 steep, 480 | 161 | 160 | 161 | 162 | 162 | 162 (+1, −0) |
| Clear, 864 | 863 | 861 | 861 | 862 | 863 | 864 (+1, −0) |
| Uneven, 576 | 453 | 447 | 448 | 450 | 452 | 453 (+1, −1) |
| Mercury west, 57 | 36 | 35 | 35 | 35 | 35 | 37 (+2, −1) |

The last set repeats two steep flights, counted once in the total above.
Every fixed cutoff moved the lost two-second tap to another fuel range
on Mercury. Six seconds lost the 31–32 s starts, eight lost 33–34 s,
nine lost 34–35 s and eleven lost 36–37 s.

* **Recovered** Mercury k = 389 west with 40 and 41 s of fuel and 2 s
  per tap. Also Io k = 4 south from clear ground with 33 s of fuel
  and Io k = 31 east from uneven ground with 42 s, both at 3 s per tap.
* **Lost** Io k = 1 east with 40 s and 2 s per tap. Stopping at 8.4 s
  left the ship over rough ground. Moving again at 15.7 s ran it dry.
  Previously the changed instruction let it pass the first patch,
  select Settle at 17.3 s and land with 11.82 kg.
* **Lost** Mercury k = 389 west with 43 s and 3 s per tap. Zero rates
  at 11.6 s carried the ship onto the slope before the Settle tap.
  Another move at 19.7 s ran it dry. Previously the first patch passed
  before the pilot could act and Settle at 22 s landed with 7.77 kg.
  The reserve check cannot predict the next footprint.

## Reproduction

Boat `bx_87bzxkqz` used `50697699` with source and test diffs applied
for each revision. Use [G182's sampling and fuel formula](../G182/HANDOFF.md#reproduction-and-checks)
with seed 1, an 8 m hover and the first six sites per body where
`map.inspect` reports the selected hazard or an empty string. Use Moon,
Mercury, Mars and Io and all four cardinal headings at 1 m/s. Each pair
below gives starting hover seconds and seconds per tap.

* Steep uses G182's 30/1, 40/2, 60/1, 60/2 and 90/1.
* Clear starts already commanding the heading. Use 18/1, 20/2, 22/3,
  24/2, 26/3, 30/1, 32/2, 33/3 and 34/2.
* Uneven uses 27/2, 32/2, 36/3, 40/2, 42/3 and 50/1.
* Mercury west uses each integer from 26 to 44 s and 1, 2 and 3 s taps.

The temporary probe updated the site survey at 60 Hz and the actual panel
at 10 Hz, reading the warning then the pilot line. Sampling the survey
only at 10 Hz shifted Mercury's first clear reading to 7.5 s and gave
160 baseline steep landings. The table uses 60 Hz throughout.
Follow the panel's slider and preset handlers as in G182, cancelling the
timer on a changed action. On a climb wait for the hover instruction.
Require supported gear and full integrity after another 30 ticks.
The fixed-cutoff comparisons reused identical flights until a cue differed.
All baseline and lead flights ran separately. The lead's other change
to climb warnings changed three Mars tap sequences in the steep set
without changing those outcomes.

The shared [Rate fixture](../../../../tests/fixtures/rateHover.ts) uses
the real controller, flight, panel, terrain and Rapier with stubbed DOM
nodes and excursion UI. The committed tests send Rate commands directly.
No browser or physical input was tested here. No product files changed.

## Checks

The 40 s crossing and ignored-stop tests both failed on `5586b9e8`.
An additional test dispatched an orbital heading hold during Rate.
On `9606fd4a` the panel treated the stop hidden by **Heading holds off**
as a pending tap. The lead's `6054fdc1` corrected this. The comparison
above had no heading holds and was not rerun for that one-line correction.
All 130 tests across ten suites, scoped formatting, lint and the three
TypeScript checks passed on `6054fdc1`. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/{driftDecision,lowGravityTraverse,climbRecovery,roughRecovery,landingReserve,landingSite,panelDescent,heavyDescent,landingBraking}.test.ts src/ui/landingRisk.test.ts --maxWorkers=2 --no-color
node_modules/.bin/prettier --check tests/fixtures/rateHover.ts tests/{driftDecision,lowGravityTraverse}.test.ts
node_modules/.bin/eslint tests/fixtures/rateHover.ts tests/{driftDecision,lowGravityTraverse}.test.ts --max-warnings 0
pnpm run typecheck
```
