# P13 · Does the long session slow down?

## 1. Answer

No slowdown shows in this hour, and a player would not have noticed one. In Earth orbit after four jumps, minutes 55, 60 and 65 gave 8.7, 13.3 and 9.8 callbacks/s against 8.5 at minute 5, with graphics memory level at 96 MB. DOM nodes and event listeners rose with the jumps and only partly came back. That is a suspicion to check, not a proven leak.

## 2. Points

I read source to explain the overlay figures.

| Minute, Earth 400 km, Chase 1× | 5 | 40 | 55 | 60 | 65 |
| --- | --- | --- | --- | --- | --- |
| Callbacks/s | 8.5 | 2.3 | 8.7 | 13.3 | 9.8 |
| p95 frame, ms | 300 | 867 | 283 | 167 | 283 |
| JS heap, MB | 23.8 | 27.5 | 35.8 | 34.3 | 31.5 |
| DOM nodes | 1,417 | 1,655 | 3,384 | 2,283 | 2,816 |
| Listeners | 521 | 770 | 1,475 | 1,033 | 1,025 |
| Page elements | 366 | 701 | 362 | 366 | 523 |

Minutes 55, 60 and 65 compare best. Minute 5 has the Sun in frame, minute 40 is on the night side, and the other readings are different scenes.

**1. Old flights may outlive a jump (suspicion).** Minutes 5 and 60 both have 366 page elements, yet minute 60 holds 866 more nodes and 512 more listeners. Part of the minute 55 peak was released. Garbage collection was never forced, so the rest may only be uncollected.
- Affects: nobody visibly here. Possibly explorers who jump dozens of times, mostly on phones.
- Likely owner: the flight handover, `exchange` in `src/flight/journey.ts`, where a comment warns how a shared scope can keep "every previous flight".
- Recommend: add repeated jumps to `tests/m8-endurance/flight.pw.ts`, which has none, and compare counts after forced collection. Small to medium.

**2. The 2.3/s at minute 40 is not a trend, but it raises a question about lag.** The game drew about 2.6 images/s over minutes 35–40, the same as over minutes 5–10. Frame queuing had changed: the overlay's limit was 1 through minute 25, 3 from minute 30 to 40, and 1 again after the first jump.
- Affects: possibly players on weak computers. Three queued frames could make steering feel late (untested).
- Likely owner: `src/render/pacing.ts`, whose return to 1 may not trigger when the browser holds back callbacks.
- Recommend: test a light scene followed by a heavy one on slow graphics. Small.

**3. Loading is brief, but Earth returns unfinished.** After the jump home, "Temporary view · refining detail" was up around 53:53 and gone by 54:17 (rows 92–93). The first jump arrived within 3 s (`O1/64-binary-arrival.jpg`).
- Affects: anyone returning to Earth. The notice is honest.
- Recommend: time it on real hardware. Small.

**4. The Observatory is the heaviest moment.** "Acquiring view…" cleared within about 15 s. Reset and Close each outlasted a 3.8 s driver limit, though both worked (rows 93–94). The clock discarded 33 s in that interval, against 0.07 s in the next.
- Affects: possibly weak graphics, as late buttons. The flight was paused, so it lost no time.
- Recommend: check Close on an integrated GPU. Small.

Other delays are not slowdowns. The 4 s locator misses belong to the driver, and countdowns kept real time (57 s took about 60, row 10).

**What this capture cannot show.** Software graphics hide real frame rate, stutter, GPU memory pressure, heat and battery use. One hour with four jumps cannot separate a slow leak from late collection.

**The one measurement that settles it.** On an ordinary computer, using Chrome's built-in developer tools, park in the same sunlit Earth orbit. Record 60 s of frame times, then heap, nodes and listeners after "Collect garbage". Repeat after every second jump, for 20 jumps over two hours. Flat p95 and level counts clear it. Counts that climb with each jump confirm a leak.

## 3. Keep

- Graphics memory drops to 31–44 MB away from Earth and returns to 96 MB.
- Heap fell from 53.9 MB after landing to 27.6 MB five minutes later.
- Instruments updated 7–9 times a second throughout.

## 4. Can't tell without real people

- Whether late steering feels like a slow game or a heavy ship.
- Whether players keep one tab open long enough for point 1 to matter.
