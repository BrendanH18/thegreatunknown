**changes needed**

Review of Change A (`7c335393`, `df978db9`, Autopilot directions in menus and dialogs) and Change B (`94576f83`, Stormwatch high-orbit lift advice) against commit `35812ebc` (sandbox tree `1fd786a` in `bx_xsz65xs9`).

- **Change A:** Approved. No defects reproduced.
- **Change B:** Changes needed. One confirmed defect in `reach()` (`src/game/missionBrief.ts:569`).

---

## Confirmed defects

### B1. Stormwatch high-orbit lift is advised for Mercury, Venus, and Pluto even when the post-lift tank cannot afford the trip (and loops in high orbit for Mercury and Venus)

- **File and line:** `src/game/missionBrief.ts:569` (`if (fits || hopBetween(from, stop) !== 'child') return 'lift'`)
- **Severity:** Misleading (advice fails when followed; infinite Stormwatch loop for Mercury and Venus).
- **In `891ea1cc`?** No. `891ea1cc` did not have `reach()` or `wayBack()` (only the Jupiter→Saturn `circuit` mission advised the Stormwatch lift there). This was introduced when `reach()` was added in R03 and left unfixed for sibling planets by `|| hopBetween(from, stop) !== 'child'` in `94576f83`.
- **Steps to reproduce:**
  1. Start an Exploration (`sol`) or Sandbox (`sandbox`) flight with an active `field` or `transect` mission returning samples to `mercury`, `venus`, or `pluto` (all three satisfy `fieldWorld(body) === true`).
  2. Place the ship in Jupiter orbit at Stormwatch station altitude (`port.radius - jupiter.radius`) with a full tank (18,000 kg), at any main engine level (0, 1, 2, or 3).
  3. Read `buildMissionBoard(scene, [], '', false).active.description` and `missionHint(scene)`.
  4. Take the Stormwatch high-orbit lift (`planMeeting(system, port, ship, t, level, 'highOrbit')`, 500 kg fee → 17,500 kg remaining) and quote `{ program: 'transfer', targetId }` with the game's planner (`cockpit(...).quote(...)`), and re-read `buildMissionBoard` / `missionHint` in high orbit.
- **Expected:**
  - The guide only advises the Stormwatch high-orbit lift when `transferMargin * lifted <= tank(engine, 18_000 - highOrbitFeeKg)` (`fits === true`).
  - Mercury, Venus, and Pluto should not advise the Stormwatch lift (Mercury and Venus are out of reach on one tank at every engine level; Pluto exceeds the 1.4× safety-margin tank at every engine level and is refused at 0/25 epochs for engines 0–1).
  - A ship already in Stormwatch high orbit should never be told to dock at Stormwatch for a high-orbit lift.
- **What happened:**
  Because `hopBetween(jupiter, stop)` is `'sibling'` (`!== 'child'`), line 569 bypasses `fits === false` and returns `'lift'` at all four engine levels (0–3) in both Exploration and Sandbox:
  - **Mercury** (engines 0–3, Sol & Sandbox): `leastTransfer` after lift is `19,758 m/s` (`1.4× = 27,661 m/s`) vs post-lift tank `6,025–6,627 m/s`. Planner refuses after lift (`Needs 25,500 m/s · 5,949–6,552 available after margins`). Both at station orbit **and** after taking the lift to high orbit, the brief and HUD hint tell the pilot to dock at Stormwatch and choose `Service ship → Quote high orbit → Confirm departure`.
  - **Venus** (engines 0–3, Sol & Sandbox): `leastTransfer` after lift is `9,907 m/s` (`1.4× = 13,870 m/s`) vs post-lift tank `6,025–6,627 m/s`. Planner refuses after lift (`Needs 10,840 m/s · 5,949–6,552 available after margins`). Both at station orbit **and** in high orbit, the brief and HUD hint tell the pilot to dock at Stormwatch and take the high-orbit lift.
  - **Pluto** (engines 0–3, Sol & Sandbox): `leastTransfer` after lift is `4,790 m/s` (`1.4× = 6,706 m/s`) vs post-lift tank `6,025–6,627 m/s` (`fits === false` at all levels). At `arrivalTime + 12_000`, the planner refuses after lift at all levels (`Needs 8,550 m/s`). Across a 12-year sweep (25 epochs at 180-day steps), the planner accepts `0/25` at L0, `0/25` at L1, `5/25` at L2, and `6/25` at L3. Yet from station orbit, the brief and HUD hint unconditionally advise the Stormwatch lift at L0–L3.
  - **Verified clean targets:**
    - **Jupiter's moons:** `io` (never advises lift; direct from low orbit, `far` from high orbit), `europa` (never advises lift; `far` at L0–L2 and `never` at L3 from low orbit), `ganymede` and `callisto` (advise lift from low orbit at L0–L3; planner accepts after lift at 5,282–5,732 m/s and 4,688–4,689 m/s respectively; high orbit advises direct transfer).
    - **Saturn & Saturn's moons:** `saturn` is in `portIds` (and its `circuit` mission uses `needsStormwatchLift`, which the planner accepts at 5,282–5,810 m/s after lift); Saturn's moons are multi-hop (`hopBetween === null`), so `reach()` returns `undefined` and neither advises an invalid lift nor falsely calls them out of reach.
    - **Uranus & Neptune:** `fits === true` at L0–L3 (`3,976` and `4,434 m/s` vs `6,025–6,627 m/s`), and planner accepts both after lift (`5,282–5,810 m/s`); note also `fieldWorld` is `false` for gas giants.

---

## Change A verification (no defects reproduced)

- **Code audit:** Checked `adaptAutopilotPath` and `followAutopilotPath` in `src/ui/readings.ts` and every call site in `src/ui/flightMenu.ts`, `src/ui/flightCloud.ts`, `src/ui/journal.ts`, and `tools/flight/orbit-transfer/index.ts`, plus a codebase-wide grep for `Autopilot →`, `Autopilot ·`, and `in Autopilot`.
- **Live game probe (Chromium, `/play?seed=1&body=moon&lat=15&lon=112`):**
  - Verified `.openAutopilot span` (labelled toolbar button) is hidden at `390×844`, `1280×720`, `1319×720`, `1440×510` and visible at `1320×720`, `1440×511`, `1440×900`.
  - Engaged `Autopilot → Descend and hover` and scanned Moon to produce the `saveAdvice` string (`Keep Autopilot on. At hover, choose Autopilot → Climb to orbit → Engage instead`).
  - Verified **Flights menu** `.autosave`, **Flights leave-warning `dialog.review`** (`.risk` + `review.ariaDescription`), **Account & saves `.transfer-review`** (`<p>` + `Cancel`/`Proceed` `ariaDescription`), and **Earth Return `dialog[data-phase="restart"]`** (`#return-status` + `aria-describedby`) across `390×844`, `1280×720`, `1440×900` (and `1440×510` / `1440×511` on Flights):
    - Visible text and screen-reader description matched at every size (`Maps → Autopilot → …` when hidden, `Autopilot → …` when visible).
    - No `Maps → Maps` doubling on repeated resizes.
    - Non-Autopilot dialog copy did not change, focus remained on `Cancel`, and confirmation did not ask twice after resize.
- **Upgrade review (`src/ui/journal.ts`):** Covered by `tests/e2e/journal.spec.ts` in both Chromium and WebKit (1280×720 ↔ 1440×720, text + accessible description + one-click purchase).
- **Listener cleanup:** All four modules pass their disposal `AbortSignal` (`lifetime.signal` / `events.signal`) to `followAutopilotPath`, and aborting the signal removes the `MediaQueryList` listener (`listenersAfterAbort === 0`).

---

## Preferences / non-blocking notes

- **`adaptAutopilotPath(..., false)` asymmetry (`src/ui/readings.ts:94`):** When `useMaps` is `false`, `adaptAutopilotPath` only strips `Maps → ` before `Autopilot →`, not before `Autopilot · (Review|Check)`, `Autopilot for `, or `in Maps → Autopilot`. None of the current `followAutopilotPath` callers display those three forms (and the HUD/lesson/survey/mission callers re-adapt from raw strings), so this is not reproducible in the running game today, but making the reverse regex symmetric would prevent a future regression if `followAutopilotPath` is reused on those strings.

---

## Test counts

All commands ran in Boat sandbox `bx_xsz65xs9`:

- **Vitest (`npx vitest run src/game src/ui tests/mission-routes`):** 43 test files passed, **692 / 692** tests passed.
- **Playwright Chromium (`flight-menu`, `journal`, `flight-menus`, `flight-cloud`):** **41 / 41** passed (`flight-menu`: 17, `journal`: 8, `flight-menus`: 5, `flight-cloud`: 11).
- **Playwright WebKit (`flight-menu`, `journal`, `flight-menus`, `flight-cloud`):** **41 / 41** passed (`flight-menu`: 17, `journal`: 8, `flight-menus`: 5, `flight-cloud`: 11).
- **Custom probes (removed after running):**
  - Change B Sol-wide Stormwatch lift matrix (all Sol bodies × 4 engine levels × Sol & Sandbox) + 12-year Pluto sweep.
  - Change A live Chromium probe across `390×844`, `1280×720`, `1440×510`, `1440×511`, `1440×900` + `followAutopilotPath` abort cleanup check.

---

## What was not tested

- Live manual playthrough of Change A in WebKit at `390×844` / `1440×900` outside the 41 automated WebKit E2E tests (the custom live Autopilot-descent probe across Earth Return and Account resize ran in Chromium only).
- Non-Sol procedural systems for Change B (Stormwatch only exists in Sol).
- Real Clerk accounts or production hosting (excluded by review rules).

---

## Sandbox status

- Boat sandbox `bx_xsz65xs9` was stopped via `boat stop bx_xsz65xs9` (`bx_xsz65xs9 stopping`).

---

## Recheck

**approve**

Rechecked commit `8ac111f7` ("Stop sending pilots to Stormwatch for planets the lift cannot reach") on `t3/multi-model-gameplay-review-pass` in Boat sandbox `bx_a9frybv5` (tree `88be60b`).

### Findings

None. B1 is fixed.

### Verification summary

- **Full Sol matrix (all Sol bodies × engines 0–3 × Exploration & Sandbox × station orbit 18k/10k, high orbit 17.5k/10k, and intermediate heights `0.25H` / `0.49H` / `0.51H` / `0.75H` at 18k/10k):**
  - **Mercury & Venus:** `never` (Abandon mission) in Exploration and open-space refuelling in Sandbox at every engine level, fuel level, and height. Never sent to Stormwatch.
  - **Pluto:** Below engine 3, station orbit advises `far` ("Refuel first. A better engine also helps." in Exploration; refuelling between burns in Sandbox). At engine 3, station orbit (18k and 10k) advises the Stormwatch lift; after paying the 500 kg fee to high orbit (17.5k), advises `Autopilot → Fly to… → Pluto. Check the estimate first. If it is refused, wait for a better window.`
  - **High orbit (`17,500 kg` and `10,000 kg`):** Zero destinations advise returning to Stormwatch, and the 500 kg tug fee (`17,500 kg`) never triggers `"Refuel"`.
  - **Ganymede, Callisto, Io, Europa:**
    - `ganymede` and `callisto`: `lift` from station orbit (L0–L3, both modes, 18k and 10k) → `direct` after lift (planner accepts: `5,282–5,732 m/s` and `4,688–4,689 m/s`).
    - `io`: `direct` (18k) / `refuel` (10k) from station orbit; `far` (Exploration) / open-space refuel (Sandbox) from high orbit; never advises lift.
    - `europa`: `far` (L0–L2) / `never` (L3 at 18k, `far` at 10k) in Exploration and open-space refuel in Sandbox from station orbit; `direct` in high orbit at 17.5k; never advises lift.
  - **Uranus, Neptune, Saturn & Saturn's moons:** Unchanged (`lift` → `direct` for Uranus/Neptune, accepted by planner; `direct` for Saturn; `none` for Saturn's moons).
  - **Step-by-step from station orbit:** No loops and no unavailable actions across all tested paths. (One synthetic probe point—`io` at `0.49H` ≈ 2.97M km with engine 3 and a full `18,000 kg` tank in Exploration—returned `never` while realistic part-full fuel `10,000 kg` returned `far`; disregarded because an Exploration ship cannot reach 2.97M km with ≥ 17,900 kg fuel.)

### Test counts (`bx_a9frybv5`)

- **Vitest (`npx vitest run src/game tests/mission-routes`):** 28 test files passed, **541 / 541** tests passed (`src/game/missionBrief.test.ts`: 83 / 83, including the 6 new tests).

### Sandbox status

- Boat sandbox `bx_a9frybv5` was stopped via `boat stop bx_a9frybv5` (`bx_a9frybv5 stopping`).
