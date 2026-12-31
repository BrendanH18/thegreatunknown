# M12 Findings — Careless, impatient player (desktop and phone)

- **Build tested:** `891ea1cc` (served via `pnpm run preview` on Boat `bx_r6rkxzh4`, Chromium / Playwright 1.66)
- **Scope:** Wrong order, double-taps, open-panel stacking, Escape / Back / Forward, Autopilot/Orbit/burn/target/flight-switch races, missions spam, station arrival, landing with panels open, EVA step-outside/board/launch races, silly numeric inputs, resize/rotate, tab hide/show, crash/retry loops, and sound/settings mid-action.

---

## Confirmed findings

### 1. Orbit planner accepts arbitrarily huge `T+ (s)` burn times, breaks execution of valid earlier burns without explanation, and exposes raw internal `pointLimit`

- **Category:** Broken / Misleading
- **Reproduced:** 3 / 3 tries (desktop 1280×800, ordinary human timing, fresh `/play?mode=sol`, zero console errors)
- **Screenshots:** [orbit-huge-time.png](orbit-huge-time.png), [orbit-pointlimit.png](orbit-pointlimit.png)

**Exact steps:**
1. Open `/play?mode=sol` (dismissing the sound prompt if shown) and open the **Orbit planner** (`M`).
2. Click **Edit plan** (if collapsed), click **+ New**, enter `T+ (s) = 60` and `Prograde = 10`, and click **Add burn**. Confirm **Execute next burn** is enabled.
3. Click **+ New**, enter a large future time in `T+ (s)` — either an extreme number like `1e308` or a careless large integer like `9999999` — and `Prograde = 10`.
4. Observe the clock readout and that **Add burn** is enabled. Click **Add burn**.
5. Observe the forecast status, the burn selector/clock, the validation line, and **Execute next burn**.

**Expected:**
- Either the planner rejects burn times beyond the forecast horizon (or a sane upper bound) before **Add burn** is enabled, with a plain-language message; or adding a distant second burn does not silently disable executing a covered earlier burn, does not print raw internal tokens, and formats large delays cleanly.

**Actual:**
1. **Add burn** is enabled for any finite positive `T+` (including `9999999` and `1e308`).
2. Once added, **Execute next burn** becomes **disabled** even though Burn 1 (`Prograde 10 m/s · T+60 s`) was valid and covered, and the validation area (`div.validation`) is blank — giving the player no explanation of why they can no longer execute Burn 1.
3. The forecast banner prints the raw camelCase internal predictor reason verbatim to the player: `Partial path · 1 of 2 burns covered · pointLimit` (and on the chart, `Pe`/`Ap` markers pile up across the repeated orbits).
4. For `1e308`, `delay()` renders scientific notation with bogus minutes/seconds in both the clock (`From now +2.777777777777778e+304:44:56 · Δv in m/s`) and the burn dropdown (`Burn 2 · +2.77777777777777...`).

**Source lines responsible:**
- [src/ui/orbit.ts:255](../../../src/ui/orbit.ts#L255): draft validation calls `problem(kept, now, Infinity, budget)` (unbounded `end = Infinity`), allowing arbitrarily large `n.time`, whereas [src/ui/orbit.ts:282](../../../src/ui/orbit.ts#L282) disables `execute` using `problem(plan, now, end, budget)` against `forecast?.end`, without surfacing that reason in `status` once `dirty` is false.
- [src/physics/prediction.ts:238](../../../src/physics/prediction.ts#L238) (also lines 242 and 251: `'timeLimit'`, `'precision'`): emits raw camelCase `endReason = 'pointLimit'`, which [src/ui/orbitPlan.ts:98](../../../src/ui/orbitPlan.ts#L98) appends directly to the player-facing `summary` (`planner?.reason`).
- [src/ui/orbitPlan.ts:115-122](../../../src/ui/orbitPlan.ts#L115-L122): `delay(seconds)` computes `Math.floor(t / 3600)` and `pad(Math.floor(t / 60))` without capping huge durations.

---

### 2. Landing practice crash screen says `Try again` will "Restart Sandbox with a fresh ship and journal", but it actually restarts the landing practice

- **Category:** Misleading
- **Reproduced:** 3 / 3 tries (desktop 1280×800, ordinary human timing, zero console errors)
- **Screenshot:** [landing-practice-crash.png](landing-practice-crash.png)

**Exact steps:**
1. Open `/play?mode=sandbox` (dismissing the sound prompt if shown).
2. Open **Flights → New & saved flights → Landing**, select **Earth**, click **Practice landing**, and confirm **Start flight** (starts 25 m above Earth with 16,000 kg fuel in Rate assist).
3. Click **Cut** on the landing deck and wait ~6 seconds for the ship to crash (`EARTH · HULL 0%`, **Flight ended** dialog).
4. Read the description under **Try again** (`#retry-note`), then click **Try again**.

**Expected:**
- The **Try again** description matches what the button does (restarting Earth landing practice at the site, while noting any Sandbox save impact if applicable).

**Actual:**
- `#retry-note` says: *"Restart Sandbox with a fresh ship and journal. Restore previous local save keeps the flight before your first retry. If you earn progress on a retry, use Restore saved retry to bring it back after trying again."*
- Clicking **Try again** does not start Sandbox Earth orbit; it restarts the **Earth landing practice** (`Earth`, `Pad gap 25.0 m`, `16000 kg`, `Rate assist`), which is what `passage.retry` holds.

**Source lines responsible:**
- [src/flight/journeyPanels.ts:421-425](../../../src/flight/journeyPanels.ts#L421-L425): `retryFlight` replays `passage.retry` (the landing practice launch spec).
- [src/flight/journeyPanels.ts:675-688](../../../src/flight/journeyPanels.ts#L675-L688) and [src/ui/flightMenu.ts:212-215](../../../src/ui/flightMenu.ts#L212-L215): `createFlightEnd` only receives `mode` (`'sandbox'`) and hardcodes `Restart ${names[mode]} with a fresh ship and journal.`, without distinguishing a landing practice retry from an orbital Sandbox restart.

---

## Suspicions

None. (An early automated run saw `page.goForward()` fail with CDP `Not attached to an active page` after switching flights in-place and pressing Back twice; a clean manual-timing repeat of `/` → `/play` → Back → Forward → keyboard `M` passed with zero errors, so that was attributed to Playwright's CDP target handling rather than a game defect.)

---

## Preferences

None.

---

## Coverage

### Tested and passed cleanly (no console errors, no stuck dialogs, focus/keyboard intact, reload sensible)
- **Seeded random walks (270 total steps across 3 seeds):** Desktop Sol (1280×800), Phone Sol (390×844 touch), Desktop Sandbox (1280×800) with random clicks, double-taps, hotkeys, resizes/rotations, visibility hide/show, Escape recovery, and reload.
- **Double-taps on important buttons:** Briefing (`Start tutorial`, `Fly on my own`), `Review burn`, Orbit `Add burn` / `Execute`, Autopilot `Engage`, Missions `Accept` / `Abandon`, Landing `Step outside` / `Board` / `Launch`, `Try again` on crash, Phone HUD pickers (`Flights`, `Maps`).
- **Keys during dialog open/close & panel stacking:** Rapid `M`, `N`, `G`, `Y`, `,`, `B` + `Escape` at 0 / 20 / 100 / 250 ms delays; nested modal `Escape` in Galaxy Atlas `Browse stars` (closed only `starPicker`, kept Atlas open) and Settings `Key bindings` remap (1st `Escape` cancelled remap, kept Settings open).
- **Browser Back / Forward:** `/` → `/play` (with Orbit open) → Back → Forward → keyboard `M` works.
- **Autopilot → steer → warp → Orbit → re-engage:** Engaged `Change altitude` (800 km), warped, steered with `W` (cleanly disengaged and cleared AP burn from Orbit), re-opened Orbit and Autopilot.
- **Plan burn → change target → delete burn → execute:** Deleting burn disabled `Execute next burn`; pressing `Enter` in flight did not fire a deleted burn. Deleting an armed burn mid-countdown cancelled guidance cleanly.
- **Change flights mid-burn:** Armed burn in Sol, switched to Sandbox via `New & saved flights`, reloaded cleanly.
- **Accept and abandon missions repeatedly:** 3 consecutive Accept (double-clicked) → Abandon cycles in Missions panel with no state drift or errors.
- **Station panel while arriving:** Opened `Space stations` (Meridian), started `Guided approach`, opened Orbit / Autopilot / Settings / Photo while arriving; confirmed Autopilot `Engage` and Orbit `Execute` stayed disabled while Station controls were active, and Station deck resumed cleanly after closing modals.
- **Landing with a panel open & EVA race:** Settled on Moon landing practice while opening Settings and Orbit; landed cleanly; ran `Step outside` → `Board` → `Launch` in immediate succession with double-taps; verified EVA state and flight hotkeys while on foot.
- **Numeric / text field validation (outside Orbit huge `T+`):**
  - Flight Menu **Seed** (`""`, `-1`, `-999999999`, `999999999999999999999999`, `abc`, `NaN`, `Infinity`, `12.5`, `0`) — all invalid values properly rejected and start disabled.
  - Flight Menu **Landing practice coordinates** (`91`, `-91`, `181`, `-181`, `abc`, `""`, `1e308`, European comma/minus `45,5` / `−120,25`) — properly validated.
  - Landing deck **Mark** coordinates (`91`, `-91`, `181`, `abc`, `""`, `1e308`, `NaN`, `Infinity`) — properly rejected; `Escape` closed the form.
  - Autopilot **Change altitude** (`-500`, `1e308`, `""`, `0`, plus pressing `Enter`) — properly marked `aria-invalid="true"` and refused to engage.
  - Galaxy Atlas **Browse stars** cell X/Y/Z (`99999`, `-99999`, `1e308`, `abc`, `""`, `1.5`) — properly rejected.
  - Flight Journal search with `<script>alert(1)</script>` — safely handled.
- **Rotate / resize during transitions & phone layouts:** 390×844 ↔ 844×390 and 320×568 ↔ 568×320 with Orbit, Landing, Station, and Observatory open; tapping `Space stations` while `Landing controls` was open cleanly closed Landing controls.
- **Tab hide and return (`visibilitychange` + `blur`/`focus`):** Tested during armed burn alignment and while holding `Space` (thrust did not stick).
- **Crash and retry loop:** 3 consecutive Earth landing crashes + double-tapped `Try again` + reload recovered cleanly (apart from Finding 2's misleading retry copy).
- **Sound and settings mid-action:** Toggled switches and volume during active Autopilot without interrupting guidance or leaving controls stuck.
- **First-time tutorial (`Start tutorial`):** Double-tapped `Start tutorial` and `Review burn`, changed target to Mars (lesson adapted cleanly to prompt re-selecting Earth), reloaded cleanly.

### Not covered / limited
- **Running completely out of fuel (`0 kg`) via continuous burn:** On Earth landing practice at full climb, 50 s of real time burned from 16,000 kg down to 12,855 kg (a full burn-down takes ~3–4 minutes); the Flight Menu did not expose an `<input type="file">` for importing a pre-drained JSON fixture without navigating further into save-file controls, so a full `0 kg` orbital dry-tank walkthrough was not completed in this pass (existing `tests/e2e/flight-recovery.spec.ts` covers `Fuel empty · No thrust`).
- **Signed-in cloud account flows & physical touch/gamepad hardware:** Out of scope for this guest/emulated-touch pass (covered by M05/M09).
