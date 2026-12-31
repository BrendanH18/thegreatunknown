# R04 · Warp, planner and landing warnings

Repairs M04.1, M04.2, M04.3, M05.5, M05.6, M12.1 and M02.2. Built on
`97677c54` and tested in Boat `bx_ncf2cupd`. The review of `99605e22` then
found ten more problems. They are repaired on top of it and tested in Boat
`bx_x2kdw469`. See **After the review** below.

## What changed

### Warp slows before solid ground (M04.1)

- `src/flight/groundGuard.ts` is new. While warping over a body without air it
  coasts a copy of the ship ahead over the real terrain and returns to 1×
  about 60 s plus half a full stop before contact, 15 minutes at most. The log
  says **Back to 1× · ground ahead**.
- Orbits and flybys that clear the ground are not slowed, including low
  orbits below the highest peaks.
- The next warp request goes ahead. A first request made when the ground is
  already that close gets **Ground ahead · Press again to warp** once, like the
  prompt before leaving a moon. After that, warp is limited to 100× until the
  danger passes. The answer counts for that fall only. Thrust, contact or
  safe coasting makes warp ask again, and turning the ship doesn't.
- Autopilot, landing Pace, burns and the survey limits keep their own rules.
- **Coasting on Kepler orbits** no longer replaces an impact warning.
- The suspicion about bound orbits was right. An outbound ship whose apoapsis
  lies beyond the sphere of influence no longer gets a false **Impact risk**.

### The planner keeps a steering reserve (M04.2)

- A plan must leave a quarter of the budget, between 5 and 25 m/s. The budget
  and the sliders show what is left after that. The refusal reads **Plan exceeds
  available Δv · keeps 25 m/s for steering**.
- A stored plan may dip into the reserve down to 5 m/s, because earlier burns
  spend some of it. The budget then says **using steering reserve**.
- Plans in old saves load unchanged. When one cannot start, the reason is next
  to the disabled button.
- If guidance still runs out, it says **Burn stopped · Not enough fuel**
  instead of **Burn fuel**.

### Later burns and forecast words (M12.1)

- A covered first burn can start when a later one is beyond the forecast. The
  planner says **Forecast ends before burn 2**.
- A burn more than two years ahead is refused before **Add burn** with
  **Choose a time within two years.** Two years is the predictor's own limit.
  Only the burn being edited is checked, so old saves load and can be changed.
- Every predictor code has player wording. Delays over 100 hours count days,
  and over a century they say **over 100 years**.

### Forecasts that reach the ground (M02.2)

- The planner says **Impact risk · Path reaches the ground on Earth** beside
  the controls, in the lesson and outside it. The lesson map says **Check
  path**. **Forecast ready** is not shown. Execute stays available.
- A path that enters air says **Air entry risk · Path enters air on Earth ·
  Drag not shown**.
- The lesson's +10 m/s burn looks and reads as before.

### Autopilot heading (M04.3)

- It shows the height above ground as **AGL**, as the HUD does, **Landed on
  Mars** when landed and **Leaving Moon** on the way out. With the deck open
  the pad gap is 8 m less than AGL, because it is measured from the feet.

### Landing deck (M05.5 and M05.6)

- When even the fastest turn from the present rotation, followed by the
  pilot's own braking, would leave less than 3 m to spare, the deck says
  **Impact risk · Turning upright** in red until the ship is upright.
- A refused warp or station request shows its reason in the status line
  beside the gauge, which stays in view on phones. Warnings and the pilot's note keep
  their own lines.

## After the review

| Finding | Repair | Test that fails on `99605e22` |
| --- | --- | --- |
| 1 · Slow starts crash in warp | The next sample is no further than the ship can fall under full gravity, with the ground rising as fast as it can. The same rule covers rest, climbs and orbits. | `groundWarp`: rest, comparison with a separate integration |
| 2 · Unarmed burn hides the ground | Only an armed burn ends the search. | `groundWarp`: Moon and Mercury |
| 3 · Wrong words for the tipped lander | The estimate starts from the present rotation and brakes as the pilot does. | `tippedDescent`: Rate and Approach at the first cue, sweep of delays |
| 4 · Burns that never light | At least 5 m/s must be left to arm a plan. | `planReserve`: small tanks, three-burn sequence |
| 5 · Warning vanishes at a ridge | An outbound ship below the highest terrain, climbing at less than 45°, gets **Terrain risk**. Deimos stays quiet. | `groundWarp`: Rhea flyby |
| 6 · One answer covers a later fall | See above. | `groundWarp`: recovery, thrust |
| 7 · Refusal hides the danger | The reason has its own line by the gauge, so it replaces nothing. | `flight-warnings`: refused warp on the deck |
| 8 · Delete refused | Any edit that lowers the total is allowed. | `planReserve`, `manual-coast`: over the limit |
| 9 · Invisible reason | **Impact risk · Press again to warp** and **Impact risk · Warp limit 100×** in the alert. | `groundWarp`, `flight-warnings`: closed deck |
| 10 · Cost | One preallocated copy of the ship, and what was checked is remembered. | `groundWarp`: samples per check |

The climbing starts in `groundWarp` also pass on the old source. The larger
comparison below covers them.

### The guard against a separate integration

A fourth-order Runge-Kutta integration with much finer steps, over airless
bodies from Deimos to Mercury.
2,400 random starts with the final code, about 343 each from rest, climbing,
topping out, vertical, in orbit, grazing and flying by. 1,864 hit the ground.

- Late by more than 5 s: 0. Missed: 0. False: 0. Early by more than 5 s: 1, by
  7.4 s, where a grazing path runs along the ground.
- The error ran from −7.4 s to 0 s, and 98% were within 0.4 s.

### Braking with a stock ship

Full tank, warped as high as the game allows, then 15 s of doing nothing, a
turn of 25 s and full throttle. No flight hit the ground during warp.

| Starts | Slowed by the guard | Stopped safely |
| --- | --- | --- |
| Rest, climbing, topping out, vertical, in orbit, 211 random starts | 190 | 190, lowest 805 m |
| The 48 latest answers of the comparison | 28 | 28, lowest 51 m at Deimos |
| Grazing, near-circular orbits, burning away from the ground | 279 | 279, lowest 177 m |
| Grazing, near-circular orbits, full retrograde stop | 47 | 27 |

- In the other cases the ground was already within the braking time at the
  start. Warp was refused at 1× with a reason, and some of those ships could no
  longer be saved: 12 of 21 in the first row and 16 of 20 in the second.
- In the third row the test sets the nose upright after the 25 s instead of
  flying the turn.
- See the retrograde stop under **Remaining risks**.

### Cost

| Case | Before | After |
| --- | --- | --- |
| 6 km orbit at 100,000× | 951 samples, about 1.9 MB | 154 samples, about 27 KB, 0.68 ms |
| 6 km orbit at 1,000× | not measured | 1.7 samples, 0.015 ms |
| 200 km orbit | not measured | no samples, 0.6 µs |

### Checks

- On `99605e22`, the new cases fail as listed: 9 in `groundWarp`, 3 in
  `planReserve`, 3 in `tippedDescent` and 3 browser cases in Chromium.
- Unit: the same 173 files as before, 2,621 passed and 1 skipped. After the
  last edits to the landing deck, the 83 files of `src/ui`, `src/game` and
  `tests/*.test.ts` ran again with 1,358 passed and 1 skipped.
- Browser, the same specs as before: Chromium passed 61 of 63. WebKit passed
  58 of 63 and skipped the usual 4.
  - One failure in both engines was the old expectation in `manual-coast`
    described below. It passes with the new one.
  - The other, **Rate above Approach range** in Chromium, ran out of its 180 s
    on the busy sandbox. Alone it takes 2.1 minutes, and 2.7 on `99605e22`.
- After the last edits: flight-warnings, landing-controls, landing-flight and
  landing-holds passed again, 35 in Chromium and 31 in WebKit with 4 skipped.
  So did manual-coast and impact-alerts, 11 of 11 in both engines.
- The autopilot and orbit-lesson specs did not run again after those edits.
- `tests/landing-deck`, which CI runs: 77 of 78 passed in both engines. The
  last one needed the fuller stand-in ship described below and then passed.
- Typecheck, ESLint, Prettier on the changed files and the bundle passed.

## Results for `99605e22`

- Before: 22 of 95 cases in the related unit files failed on the old source.
  They cover the falls, the second request, the planner reserve, the tipped
  lander, the deck's refusal and the false warning on the way out. The first
  versions of the new browser cases ran only with the repairs in place.
- After: 173 unit files, 2,579 passed and 1 skipped. These are `src/flight`,
  `game`, `ui`, `physics`, `autopilot`, `ship`, `core`, `tests/autopilot` and
  every `tests/*.test.ts`.
- Browser: flight-warnings, impact-alerts, orbit-lesson, landing-controls,
  landing-flight, manual-coast and all four autopilot specs. Chromium passed
  60 of 60. WebKit passed 56 and skipped 4 that were already Chromium only.
- `pnpm run typecheck`, ESLint and Prettier on the changed files, and the
  production bundle passed.

## Evidence

- [Warp back at 1× over Rhea](slowed.png), the flight that ended in
  [Surface impact](../M04/warp-impact.png) before. Slowed at 36.4 km and
  507 m/s. A second `]` then selects 2×.
- [Tipped lander](turning.png) at the first cue, and [later in the
  fall](deck-refusal.png) with the refused warp below the warning.
- [Reason for the refused warp](warp-reason.png) with the deck closed.
- [Plan over the limit](over-limit.png) with **Delete** available.
- [Autopilot over Mars](height-mars.png), [before](../M04/mars-height.png).
- Lesson with −350 m/s at [1280](lesson-ground-1280.png) and
  [390](lesson-ground-390.png) pixels.
- [Older plan](older-plan.png), [before](../M04/budget-planner.png).
- [Distant second burn](distant-burn.png) with the first still executable.
- Deck refusals at [580](deck-station-580.png) and
  [390](deck-warp-390.png) pixels.

## Existing tests changed

- `tests/e2e/manual-coast.spec.ts` expected an older 679 m/s plan to refuse a
  cut to 656 m/s. Finding 8 allows it. The test now refuses 680 m/s instead.
- `tests/landing-deck/panel.pw.ts` gives its stand-in ship an attitude and
  rotation, which the turning estimate reads.
- `tests/flightCheckpoints.test.ts` planned 6107 m/s of a full tank, which now
  leaves too little. It plans 6080 m/s and burns 3 s instead of 1 s to go
  over budget.
- `tests/bearingRecovery.test.ts` expected **Impact risk** at Deimos for a ship
  that never comes back. A probe followed it out to Mars after 837 s without
  contact. Enceladus still expects the warning.

## Remaining risks

- The slowdown gives time to react. It does not promise a safe landing. A
  pilot who warps on can still crash.
- **A full retrograde stop from a grazing, near-circular orbit can still
  crash.** The ship loses its orbital speed long before the burn ends and drops
  further than its height. No earlier slowdown changes that. Burning away from
  the ground works. The game does not say which way to burn.
- On very low hops the whole flight is inside the 60 s, so each hop asks once
  before it warps, and warp stays at 100× or less.
- Bodies with air rely on the existing slowdown at the atmosphere.
- Plans within 25 m/s of the whole tank are now refused.
- If the path hits the ground before a later burn, the plan cannot start until
  that burn is changed or deleted. The planner says so.
- The air warning reads the forecast's points. A very brief graze between two
  points can be missed.
- The turning cue also shows in Approach for a ship that stops with less than
  3 m to spare. After it, a ship that stops in time can still drift into a
  hard landing, as Rate did after a delay of 1.4 s.
- `src/ui/index.ts` gained four lines. R02 and R03 edit the same file.
- `src/ui/orbit.css` changes only inside the `.teaching` block. R01 is
  editing the lesson rules at the end of the same file.
