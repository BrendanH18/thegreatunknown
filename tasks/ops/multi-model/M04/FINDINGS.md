# M04 · Do the instruments tell the truth?

Build `891ea1cc` in `bx_xjpaksq9`. Three confirmed findings, most harmful
first. Nearly every reading checked matched the simulation behind it.

"Headless" means the real actions, clock, pilot, stepper and planner with
input, audio and storage absent. "Browser" means `pnpm run preview` in
Playwright Chromium at 1×, 0.5 scale, Low preset, with real keys and controls.
Some buttons were clicked by script because the frozen test clock stops
Playwright's own click from settling. The clock only sets the frame timestamps.

The scripts in `probes/` were removed after the review. [Commit `fd5cdf36`](https://github.com/BrendanH18/thegreatunknown/tree/fd5cdf36efda7d699c03a3e37301de03a9f612a1/tasks/ops/multi-model/M04/probes)
keeps them.

## Confirmed

### 1. Time warp flies the ship into airless ground without slowing (Broken)

Warp returns to 1× by itself for an atmosphere, a change of primary and a
planned burn. Nothing does so for ground without air. The only warning is
also covered as the pilot selects 1,000× or more.

Steps, in the browser:

1. Open `/play?seed=1&body=rhea`. Press M, set T+ 62 and Prograde −160, then
   **Add burn** and **Execute next burn**.
2. After the burn the HUD says **Impact risk · Check periapsis** at 1,463 km.
3. Press `]` six times, to 10,000×.

- Expected: a drop to 1× with time to brake, as at an atmosphere.
- Actual: the flight log **Coasting on Kepler orbits · thrust returns to 1×**
  replaces the impact warning. The ship goes from 1,427 km to
  **Flight ended · Surface impact** in about 0.8 s of play. The warning never
  returns. At 1,000× it returns after four seconds, warp still never drops
  and the flight ends the same way.
- Frequency: browser 2 of 2 (10,000× and 1,000×). Headless, with the landing
  gear present, 20 of 20: Moon, Mercury, Callisto and Rhea, each capped at
  10×, 100×, 1,000×, 10,000× and 100,000×. At 10,000× the last frame before
  impact was 24 to 96 km up.
- Source: `src/flight/ticks.ts:380-490`. The step ends with `surface` only on
  contact, and that is when warp drops. `src/flight/actions.ts:518` posts the
  message that hides the warning, and `src/ui/index.ts:816` lets any message
  replace it.
- Tried to disprove: the forecast does say `surface`, and the warning shows
  before warping. The end screen offers an earlier checkpoint, so the loss is
  what was flown since then. Survey missions already have a guard for this
  (`surveyWarpLimit`, `src/game/missionBearing.ts:38`), added after crashes
  during the last pass. Ordinary flight does not use it.
- Evidence: [end screen](warp-impact.png), `probes/impact.browser.mjs`,
  `probes/impact.test.ts`.

### 2. The planner accepts a burn for the whole Δv budget, then drops it before ignition (Misleading)

Turning the ship uses fuel from the same tank. The planner compares the plan
with the full budget, so a burn close to it is accepted, armed and coasted to.
Guidance then finds too little fuel and stops while the ship is turning.
Afterwards **Execute next burn** is disabled and nothing in the planner says why.

Steps, in the browser:

1. Open `/play?mode=sol`, press M. The budget reads `Δv 0.0 / 6117.7 m/s`.
2. Set T+ 600 and Prograde 6117.7, then **Add burn**. It says
   **Forecast ready · 1 of 1 burns covered**.
3. Choose **Coast at 100× and execute next burn** and wait.

- Expected: a refusal when planning, with the margin to leave, or a burn that
  uses what is there.
- Actual: with about 40 s to ignition the log says **Burn fuel · 6117.700 m/s
  remaining** with 18,000 kg aboard. The engine never lights. The planner then
  shows `Δv 6117.7 / 6117.7 m/s`, **Forecast ready** and a disabled Execute with
  no reason. One run also showed **Over-budget burns excluded from autosave ·
  Edit in Orbit** in flight.
- Frequency: browser 3 of 3 completed runs (6117.7 at T+600, −6117.7 at
  T+700, 6117.5 at T+600). A fourth run timed out before a result. Headless
  with the slider at its maximum: 15 of 18, failing at every tank from 100 to
  9,000 kg. A full tank passed because rounding down left 0.7 m/s.
  Leaving 1 m/s failed 12 of 18, 2 m/s failed 2 of 18, and 5 or 10 m/s never
  failed.
- Source: `src/flight/planning.ts:43` compares the plan's cost
  with `ship.deltaV` and keeps no steering margin. `src/ship/guidance.ts:73-77` stops with `fuel`.
  `src/flight/planning.ts:191` words the message. `src/ui/orbit.ts:262` writes
  the reason only while a draft is being edited.
- Tried to disprove: Autopilot's **Fly burn plan** keeps 25 m/s for steering
  and says so, so the margin is known. Only the manual planner lacks it.
- Evidence: [planner afterwards](budget-planner.png),
  `probes/budget.browser.mjs`, `probes/budget.test.ts`.

### 3. Autopilot's height line ignores the ground (Misleading)

Near or on the ground the Autopilot heading gives height above the mean
radius as "up". Over low ground it is negative. It also calls a parked ship
suborbital.

Steps, in the browser:

1. Open `/play?seed=1&body=mars&lat=-4.5&lon=137.4`. The ship hovers with a
   Pad gap of 25.0 m.
2. Press Y.
3. Return, choose **Settle −0.5**, land and press Y again.

- Expected: the height the other instruments show, and "Landed" on the ground.
- Actual: **Suborbital over Mars · -896.0 m up** in the hover. After landing,
  with the HUD at **Landed** and Pad gap 0.03 m, it says **Suborbital over
  Mars · -920.9 m up**. On the Moon at 15, 112 the 25.0 m hover reads
  **906.3 m up**.
- Frequency: every time. Mars hover 3 of 3, Mars landed 1 of 1, Moon hover
  1 of 1. Earth and Titan have the same wording with a plausible number.
- Source: `src/ui/autopilot.ts:583-585`. It subtracts the mean radius and
  never reads `flight.clearance` or `ship.landed`.
- Harm is low. Every program is correctly refused on the ground.
- Evidence: [Autopilot over Mars](mars-height.png), `probes/height.browser.mjs`,
  `probes/land.browser.mjs`.

## Suspected

- The same heading tests only for a periapsis below ground. A ship escaping
  outbound on such a path should read "Suborbital" although it is leaving. Read
  in the source. The browser run timed out before the burn ended.
- `hazard()` in `src/game/guide.ts:116` warns of impact on any bound orbit with
  a low periapsis, even if its apoapsis lies outside the sphere of influence.
  Not flown.

## Preference

- With surface assist off near the ground, the HUD changes from **Surface
  0.00 m/s** to **Speed 239.5 m/s** on Mars while the ship has barely moved. The
  label does change and the number is the correct inertial speed, but nothing
  names the frame.
- The planner forecasts patched conics while flight below 1,000× includes other
  bodies. At Io, three burns forecast 217 × 346 km and flew 206 × 374 km. The
  planner says "patched conics". Elsewhere the difference was a few km or less.

## Covered, with no fault found

| Area | Checked |
| --- | --- |
| Autopilot orbit changes | 428 flights at 16 bodies. Δv within the quote, arrival within 120 s + 1%. I compared final orbits by reading about 30, not by an automatic check |
| Autopilot transfers | 16 flown of 25 asked, including Earth–Moon both ways, Venus, Mars and moons of Jupiter, Saturn, Neptune and Pluto. Fuel left was never below the quote and arrival was within 5 h. Nine refusals gave a reason |
| Descend, hover, climb | Moon, Europa, Charon, Rhea and Callisto at 60 and 500 m. Braking plus the quoted hover rate accounts for the fuel used. Climbs used less than quoted and ended at the promised height within 2 s |
| Planned burns | 64 plans at 8 bodies, all axes and up to three burns. Every burn completed with 0.000 m/s left |
| Forecast against coast | 14 escapes, high ellipses and moon departures at 100×, 1,000× and 100,000×. SOI times matched on rails and were within about 2% below 1,000× |
| Telemetry | Altitude, energy, density and apsides recomputed each frame, with one mismatch on a single frame at the edge of Titan's air. No NaN or infinity, including a generated binary |
| Atmosphere | Earth, Mars, Venus, Titan and Jupiter. Always 1× in air |
| Warp and nodes | Drops to 1× exactly 400 s before an unarmed burn from 100×, 1,000× and 100,000× |
| Stale readings | Target change, warp, pause, an expired burn and a burn in the past |
| Browser panels | HUD, planner, System chart and Autopilot at Jupiter, Titan, Moon, Mars and Earth, landed, docked and on an escape through an SOI change. Cockpit throttle and fuel agree with the HUD |

## Not covered

- Atlas route quotes, station approach numbers and undocking. My script read
  the panels while docked but failed after Depart.
- The binary system on screen. The link I tried opened Earth, so binaries were
  checked headless only.
- Transfers around a generated system, engine upgrades in the sweeps, touch
  layouts, Firefox and WebKit.
- Planned burns placed beyond an SOI change were not flown.

## Sandbox note

A helper in the Pi's shared `/tmp` was overwritten by M01's, so two or three of
my early commands ran in M01's sandbox `bx_h64xync7`. The test run failed at
startup. It left a `~/m04` folder with four small logs and an npx cache there
and changed no game files. I have not touched that sandbox since.
