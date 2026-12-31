# R04 · Warp, planner and landing warnings

Repairs M04.1, M04.2, M04.3, M05.5, M05.6, M12.1 and M02.2. Built on
`97677c54` and tested in Boat `bx_ncf2cupd`.

## What changed

### Warp slows before solid ground (M04.1)

- `src/flight/groundGuard.ts` is new. While warping over a body without air it
  follows the ship's conic against the real terrain and returns to 1× about
  60 s plus half a full stop before contact, 15 minutes at most. The log says
  **Back to 1× · ground ahead**.
- Orbits and flybys that clear the ground are not slowed, including low
  orbits below the highest peaks.
- The next warp request goes ahead. A first request made when the ground is
  already that close gets **Ground ahead · Press again to warp** once, like the
  prompt before leaving a moon. After that, warp is limited to 100× until the
  danger passes.
- Autopilot, landing Pace, burns and the survey limits keep their own rules.
- **Coasting on Kepler orbits** no longer replaces an impact warning.
- The suspicion about bound orbits was right. An outbound ship whose apoapsis
  lies beyond the sphere of influence no longer gets a false **Impact risk**.

### The planner keeps a steering reserve (M04.2)

- A plan must leave 25 m/s, or a quarter of a small tank. The budget and the
  sliders show what is left after that. The refusal reads **Plan exceeds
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

- While thrust is off for the turn upright and even the fastest turn followed
  by full thrust would not stop the ship, the deck says **Impact risk · Turning
  upright** in red. Otherwise the existing cues and their order are unchanged.
- A refused warp or station request shows its reason in the deck's message
  line. When a caution holds that line, the reason goes in the note below it.

## Results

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
- Cost of the ground check: 0.2 to 1 µs per tick on a clear orbit. Close to the
  ground it is 17 µs at 1,000× and 0.14 ms at 100,000×, where the whole tick
  takes 4.4 ms. The worst single check took 3.2 ms.

## Evidence

- [Warp back at 1× over Rhea](slowed.png), the flight that ended in
  [Surface impact](../M04/warp-impact.png) before. Slowed at 36.4 km and
  507 m/s. A second `]` then selects 2×.
- [Tipped lander](turning.png).
- [Autopilot over Mars](height-mars.png), [before](../M04/mars-height.png).
- Lesson with −350 m/s at [1280](lesson-ground-1280.png) and
  [390](lesson-ground-390.png) pixels.
- [Older plan](older-plan.png), [before](../M04/budget-planner.png).
- [Distant second burn](distant-burn.png) with the first still executable.
- Deck refusals at [580](deck-station-580.png) and
  [390](deck-warp-390.png) pixels.

## Existing tests changed

- `tests/flightCheckpoints.test.ts` planned 6107 m/s of a full tank, which now
  leaves too little. It plans 6080 m/s and burns 3 s instead of 1 s to go
  over budget.
- `tests/bearingRecovery.test.ts` expected **Impact risk** at Deimos for a ship
  that never comes back. A probe followed it out to Mars after 837 s without
  contact. Enceladus still expects the warning.

## Remaining risks

- The slowdown gives time to react and brake with a stock ship. It does not
  promise a safe landing. A pilot who warps on can still crash.
- On very low hops the whole flight is inside the 60 s, so each hop asks once
  before it warps, and warp stays at 100× or less.
- Bodies with air rely on the existing slowdown at the atmosphere.
- Plans within 25 m/s of the whole tank are now refused.
- If the path hits the ground before a later burn, the plan cannot start until
  that burn is changed or deleted. The planner says so.
- The air warning reads the forecast's points. A very brief graze between two
  points can be missed.
- The turning cue assumes a fast turn so that it never cries wolf. It can
  appear a moment after the ship is already lost.
- `src/ui/orbit.css` changes only inside the `.teaching` block. R01 is
  editing the lesson rules at the end of the same file.
