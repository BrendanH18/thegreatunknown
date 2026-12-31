# E1 · The Moon course from the lesson's orbit, and Meridian after the coast

All flights used the game's own actions, clock, guidance, planner and n-body step at the reviewed source, from a script in Boat. No browser was used, so nothing here covers how it looks. The new course is a prototype beside the game: it suggests burns, and the game flies them. The fresh course reproduced the game's own test (2,675 kg after braking).

## 1. Can the Moon course start from the lesson's orbit?

**Yes.** Every requested case reached lunar orbit. Today's game refuses all of them.

The method is D02's: find when the ship passes the stored departure point, then suggest the stored velocity after the burn minus the ship's own, in whole m/s and whole seconds. The same again at the correction. Braking and lowering use today's rules.

| Case | Departs, min after start | Departure (prograde / normal / radial), m/s | Moon pass before correction, km | After, km | Correction, m/s | Lunar orbit, km | Fuel left, kg |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Today, fresh | 93.5 | 3,128 / 0 / 0 | 124,970 | 5,100 | 759 | 297 × 6,342 | 2,194 |
| Lesson at 1 min | 93.9 | 3,118 / 0 / 3 | 124,870 | 5,015 | 759 | 304 × 6,270 | 2,198 |
| Same, then D03's coast | 93.9 | 3,118 / 0 / 3 | 124,870 | 5,015 | 759 | 304 × 6,269 | 2,198 |
| 2 min | 93.9 | 3,118 / 0 / 4 | 124,890 | 5,011 | 759 | 303 × 6,263 | 2,198 |
| 5 min | 93.9 | 3,119 / 0 / 7 | 124,642 | 5,113 | 761 | 303 × 6,329 | 2,189 |
| 10 min | 93.9 | 3,122 / 0 / 12 | 123,937 | 5,075 | 763 | 298 × 6,291 | 2,178 |
| Steered for a minute (73 kg), lesson at 3 min | 93.9 | 3,118 / 0 / 5 | 124,900 | 4,991 | 759 | 300 × 6,246 | 2,173 |
| Fired +16 early, no lesson burn | 94.1 | 3,112 / 0 / −1 | 124,888 | 5,086 | 760 | 297 × 6,319 | 2,194 |
| Fired +16, then the lesson | 94.5 | 3,102 / 0 / 1 | 124,887 | 5,041 | 760 | 299 × 6,287 | 2,196 |
| Lesson one orbit later | 186.3 | 3,118 / 0 / 4 | 124,686 | 5,293 | 759 | 298 × 6,835 | 2,199 |

Passes are heights above the Moon. The trip takes 3.8 to 3.9 days of game time.

**Limits.** What matters is how far the new orbit misses the stored departure point.

| Miss at the departure point | Flown | Result |
| --- | --- | --- |
| Up to 5 km | Lesson at 1–10 and 85 min; burns early in the orbit of +20 to +200, −16, −50, 16 and 50 sideways or up/down | Pass 4,890–5,260 km, 2,009–2,199 kg left |
| 12–44 km | Lesson at 20–75 min (worst at 46), −10 at 46 min, 50 sideways at 23 min | Pass 4,665–6,664 km, 2,038–2,236 kg left |
| 53–71 km | +15 or +20 at 46 min | Works, 1,932 and 1,857 kg left |
| 107–364 km | +30 to +100 at 46 min | Poor. Pass 6,452 to 19,300 km, 1,638 down to 579 kg left |

| Orbits late | Pass, km | Result |
| --- | --- | --- |
| 1 | 5,293–5,436 | Good |
| 2 | 6,674–6,791 | Good, lunar orbit up to 8,813 km high |
| 3 | 8,843–8,921 | Outside today's 8,000 km check |
| 5, 8 | 14,904, 23,339 | Poor. After 8 the lunar orbit is no longer usable |

**Safe offer: a miss of at most 40 km and at most two orbits late.** The first window closes about 91 minutes after the start (calculated), then reopens every 92.4 minutes.

## 2. Turning fuel

**One tick of steering closes the course today**: 0.017 kg. The test is `fuel !== tank`.

| Steering before departure | Used, kg | Tolerance that keeps every step open |
| --- | --- | --- |
| Turn and stop (D02's cards) | 1.4 | 5 kg |
| 8 s held | 16 | 20 kg (5 fails) |
| 60 s held | 73 | 100 kg (20 fails) |

- **D02's "few kilograms" covers its own two cards, but not a pilot who plays.** I patched the game's `lunarPlan` in the sandbox to check this. With 100 kg, all six existing course tests still pass.
- **Relaxing only the first check isn't enough.** The later checks allow 5 kg per turn, so 16 kg of steering loses the correction.
- **Accuracy is not the constraint.** Turning moved the path by about 1 m. Missing fuel lowers the pass by 44 km per 100 kg: 5,056 km at 100 kg, 4,926 km at 400 kg, still a good lunar orbit with 2,065 kg left.

**Use 250 kg in every fuel check.** It also covers the dearer correction after a late lesson (up to 174 kg). 250 itself was not flown.

## 3. Meridian after the coast

The coast took 46.4 minutes of game time: 29 s at 100×, 5 s at 1,000×.

| Sea trials started | Distance, km | Quote | Total fuel to dock, kg | Game time to dock |
| --- | --- | --- | --- | --- |
| At the start | 0.16 | Not needed | 54 | 1.8 min |
| Right after the lesson burn | 0.17 | Not needed | 252 | 7.2 min |
| 5 min later | 3.1 | 12.0 m/s, 65 kg | 115 | 48 min |
| **At the high point** | **90.8** | **30.3 m/s, 164 kg, 2.25 h** | **215** | **2.3 h** |
| High point after +16 or +26 m/s | 146, 238 | 48.6 or 79.3 m/s | 313, 476 | 2.3 h |
| **One more orbit** | **253** | **50.8 m/s, 274 kg, 2.25 h** | **325** | **2.3 h** |
| Five more orbits | 921 | 85.8 m/s, 461 kg | 511 | 5.9 h |

**Sea trials stays as easy.** All these runs docked, fitted an instrument, left and earned 2 merit. The transfer passes at once for the player, leaving under two minutes of approach at 1×. Service then refills the tank for free. Docking straight after the burn is the dearer choice, because the ship is leaving at 10 m/s.

**An existing trap:** one minute after the burn (0.76 km), **Guided approach** starts, drifts past 1 km and stops with "Out of docking range". The pilot then needs **Quote transfer**.

## What a builder should change

- **D02:** build the second change. Offer it by miss distance and orbits late, not by lesson time. Replace "Window passed" with the next window. Use 250 kg everywhere. Loosen the correction's checkpoint too, which today refuses all these orbits.
- **D03:** ship the coast. Drop the station warning, and expect about 91 km and 164 kg.
- **Together:** after the coast and Sea trials (about 3.1 h), the third window at 4.6 h is still open. A flight from Meridian's orbit in that window worked. The whole chain was not flown in one run.

## Scripts

[moon.test.ts.txt](moon.test.ts.txt), [station.test.ts.txt](station.test.ts.txt), [run.sh.txt](run.sh.txt), [patch.sh.txt](patch.sh.txt)
