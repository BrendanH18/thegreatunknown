# G168 · Wait for drift to stop before Settle

After **Zero rates** over a clear footprint at 3.5–5 m, the
[deck](../../../../src/ui/landingRisk.ts) shows **Stopping drift** while
the ship is still moving at 0.08 m/s or more and braking and descent
leave the usual 15 seconds of hover. Below that reserve the pilot can
still use Settle to finish a slow stop. The last-tap and dry touchdown
checks are unchanged. Once stopped over clear ground with fuel to spare,
the normal hover instruction can take over.

During a free Settle at or below 5 m, keep the extra 11 seconds in the
fuel check while moving or over uneven ground. This covers a pilot who
selects Settle early. Below 3.5 m keep the hazard visible without
suggesting another sidestep. No controller or contact changes.

## OP109 replay

Boat `bx_39feahrq`, base `623cad07`. Replayed the 534 saved OP109 run 2
starts with its scratch pilot, real controller and gear at 60 Hz, deck
samples at 10 Hz and two or three seconds per tap. Success required
support at full integrity after another half second. The first two
columns of results come from the supplied paired traces.

| Intact landings | Before G166 | G166 | G168 |
| --- | ---: | ---: | ---: |
| Stationary | 66/135 | 112/135 | 112/135 |
| Moving | 304/399 | 298/399 | 316/399 |
| Moving flights that acted on Raise Vertical after Settle in G166 | 18/22 | 3/22 | 18/22 |

G168 kept every G166 stationary win and all three wins in the group of
22. No replay showed Raise Vertical after Settle. At Mercury 44.803728°,
105.399566°, the pilot tapped **Zero rates** at 2.6 s, saw **Stopping drift** at
2.7 s and reached uneven ground at 5.2 s. Continuing north, the pilot
selected Settle at 16.6 s and landed with 42.1 kg. Waiting until only
11 seconds remained beyond drift and descent lost one more moving
flight and one stationary flight compared with the 15-second rule.

Across all moving flights, 22 gained support and four lost it compared
with G166. In those four, G166 crossed uneven ground late in Settle.
The climb cue disappeared before the pilot could act. Now the pilot can move
again. Continuing north missed the next safe stop. Reversing south on
the retry landed all four with 23.1 kg on Mars, 9.2 kg on Io, 24.9 kg
on Mercury and 4.8 kg on the Moon. These retries are outside the table.
The pilot still chooses the direction. The deck cannot predict the
length of a clear patch or guarantee a landing.

## Checks

The two [braking checks](../../../../tests/landingBraking.test.ts) and
three updated [Mars flights](../../../../tests/landingReserve.test.ts)
failed on the base. All 88 tests in the six suites below passed with
G168. The original roughRecovery Mars test expected immediate Settle.
With G169's companion test file (blob `5234e041`), all 95 tests in
seven suites passed. Scoped ESLint, Prettier and Node TypeScript passed.
No browser or device checks in this task. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot
node_modules/.bin/eslint src/ui/landingRisk.ts tests/landingReserve.test.ts tests/landingBraking.test.ts --max-warnings 0
node_modules/.bin/prettier --check src/ui/landingRisk.ts tests/landingReserve.test.ts tests/landingBraking.test.ts
node_modules/.bin/tsc -p tsconfig.node.json
```
