# G167 · Time to act over uneven ground

Boat `bx_b9vac7eq`, Sandbox seed 1, [real controller and gear](../../../../tests/fixtures/journey.ts).
The temporary OP106 pilot sampled the same fuel advice as the Rate panel
at 10 Hz while stepping physics at 60 Hz. It waited two or three seconds
for each control, cancelling a pending tap if the instruction changed.
Settle and Try Settle use the same control. A hazard alone caused no
movement. Where the pilot had to choose again it continued in the same
direction unless specified below. Success meant landed at full integrity
after another half second, including dry touchdowns.

## Starts

Each stationary hover tried East +1, East −1, North +1 and North −1 m/s
at each delay. The first two repeat OP106. The others use the first
uneven site in each body's OP106 sample with the site picker seeded at 167.

| Body | Latitude, longitude (degrees) | Pad gap (m) | Fuel (kg) |
| --- | --- | ---: | ---: |
| Mars | −15, 145.00016 | 4 | 132 |
| Moon | 23.221735527505416, −79.31661128997803 | 4 | 58 |
| Mars | −6.834905346312986, −143.14791562182268 | 4.5 | 165 |
| Moon | −18.89626173251134, −64.35027016529361 | 4.8 | 78 |
| Io | 54.53730426474348, 30.64249029878644 | 4.4 | 85 |
| Mercury | −55.58767620268635, 141.84606038119927 | 4.8 | 172 |

Separately, three Mars flights began over the clear practice site
(−15°, 145°) with East +1 m/s selected, at 4.5 m with 154 or 180 kg
and 4.8 m with 160 kg. Count each heading only if a fresh move was
commanded. When the ship carried through to clear ground on its own,
count the common flight once.

## Intact landings

| Guidance | Hover, 2 s | Hover, 3 s | Moving, 2 s | Moving, 3 s |
| --- | ---: | ---: | ---: | ---: |
| Base `1f132931` | 18/24 | 12/24 | 9/9 | 4/6 |
| Eight seconds earlier over rough ground, blob `4717cc6f` | 22/24 | 19/24 | 9/9 | 4/6 |
| Tapered allowance and limited Settle, blob `923b7afc` | 23/24 | 21/24 | 7/9 | 5/6 |
| Eight seconds including motion and braking, blob `c2ff6c98` | 23/24 | 21/24 | 3/3 | 3/3 |
| Eleven seconds and Settle on the last tap, blob `01df9ae3` | 23/24 | 23/24 | 3/3 | 3/3 |
| Eleven seconds and vertical cost for the last tap, blob `2b34a786` | 23/24 | 23/24 | 3/3 | 3/3 |

On the second Mars site at North +1 and two seconds per tap, the earlier
warning disappeared when the footprint cleared at 9.3 s. It returned at
11.1 s, or at 10.8 s with the taper. The ship was still accelerating.

The limited Settle recovered the westbound 58 kg Moon flight at three
seconds. The ship cleared at 18 s, the pilot selected Settle at 21 s
and landed dry. Three moving starts that had landed before now failed.
After braking onto rough ground and choosing North −1, Zero rates to
stop changed to Settle during the reaction. The ship then drifted back
over rough ground and crashed with fuel left. At 154 kg it had 18.5 kg
left with two seconds per tap and 12.8 kg with three. At 160 kg it had
17.8 kg left with two seconds per tap.

## Braking into rough ground

The last three versions warned early enough to stop short of the rough
ground at all three moving starts. To keep real crossings in the sample,
I added enough fuel for roughly the extra hover time at the first two
gaps. At 192 and 198 kg with `c2ff6c98`, then 206 and
212 kg with `01df9ae3`, all 13 distinct flights per
version landed intact. At 4.8 m with three seconds to respond, the
ship passed through the uneven patch without a new direction.

With both eleven-second versions I also delayed reading the deck until the original
warning position. From there I allowed the full reaction time on each
control. All 16 landed intact on each version, including the three
previous losses. Fuel below is for `2b34a786`.

| Pad gap | Fuel | First reading | Seconds per tap | Fuel at support across four headings |
| --- | ---: | ---: | ---: | ---: |
| 4.5 m | 154 kg | 8.7 s | 2 | 2.9–12.6 kg |
| 4.5 m | 154 kg | 8.7 s | 3 | 0–3 kg |
| 4.8 m | 154 kg | 8 s | 2 | 3.4–7.5 kg |
| 4.8 m | 160 kg | 9.3 s | 2 | 2.8–18 kg |

## Remaining limits on both eleven-second versions

- Mars 132 kg, North −1, three seconds. After braking, the next
  sideways cue ran from 12.2 to 14.5 s before only Uneven ground
  remained. A pilot waiting three seconds could not use that cue.
- Moon 78 kg, North −1, two seconds. Drift carried Settle back over
  uneven ground. After Zero rates the move cue lasted 0.9 s before
  the gap fell below 3.5 m. Both flights ran dry and crashed.
- Choosing the reverse direction for a second move can help or hurt.
  At 160 kg on Mars with three seconds per tap, North −1 then +1
  landed with 5.9 kg from the first site at 4 m. From the slightly
  different [G162](../G162/HANDOFF.md) site at 4.5 m that reversal
  failed after succeeding on `923b7afc`. The ship drifted back onto
  rough ground before the three seconds to select Settle elapsed.
  Continuing south landed dry at both heights.
- On Mercury, North +1 crossed falling ground. Above a 5 m gap the
  fuel cue disappeared for 1.5 s at the faster reaction and 0.6 s at
  the slower one. Both flights reached the next clear patch and landed
  with more than 30 kg. The probe followed only the fuel cues.

The [three regression flights](../../../../tests/roughRecovery.test.ts)
cover quick clearance on Mars, a long northward move on Io and a clear
patch too short to stop on Mercury. The Io and Mercury tests failed
on the base. Both early variants lost the Mars cue at 9.3 s. All three
passed with each of the last three variants. These are selected controller
journeys, with no browser, physical input device or other engine tested.

## Checks

On Boat with the G166 panel file from `5dcb5bc5` (blob `2b34a786`)
copied into the base checkout, the three tests passed together in
2.57 s. Scoped ESLint, Prettier and the Node TypeScript check passed.
Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts
node_modules/.bin/eslint tests/roughRecovery.test.ts
node_modules/.bin/prettier --check tests/roughRecovery.test.ts
node_modules/.bin/tsc -p tsconfig.node.json
```
