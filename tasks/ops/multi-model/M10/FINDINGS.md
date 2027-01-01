# M10 Review Findings · Copy, Instructions and Promises vs. Actual Behaviour

Reviewed commit: `891ea1cc` (built and served via `pnpm run preview` on Boat `bx_jk5gy9n5`, Playwright Chromium at 1280×800 with fresh synthetic profiles).

---

## Confirmed findings

### 1. Broken / Misleading · `Execute burn` (`Enter`) key binding cannot execute a burn anywhere

- **Severity:** Broken / Misleading
- **Frequency:** 3/3 tries (default `Enter` in Orbit planner, default `Enter` in free flight, and after rebinding `Execute burn` to `B` in free flight)
- **Steps to reproduce:**
  1. Launch a fresh **Exploration · Earth** flight (`/play?intro=1` → **Fly on my own**).
  2. Open **Settings** (`,`) → **Key bindings** and observe **`Execute burn` = `Enter`**. Close Settings.
  3. Press `M` to open **Orbit planner**, enter `10` in **Prograde**, and click **Add burn**. Verify **Execute next burn** is enabled.
  4. Click a non-button area of the Orbit planner (e.g. the forecast status) and press `Enter`.
  5. Click **Return to flight**, focus the flight view, and press `Enter`.
  6. (Optional) In **Settings → Key bindings**, swap **`Execute burn`** with **`Photograph`** (`B`), close Settings, and press `B` in free flight.
- **Expected:** Pressing the **`Execute burn`** key executes the planned burn (either from the Orbit planner or from free flight), or no dead key binding is advertised.
- **Actual:**
  - Inside the Orbit planner, pressing `Enter` does nothing (`dialog.tgu-orbit[open]` stays open, burn is not armed). Because the planner is an open `<dialog>`, `createInput` suppresses all flight key bindings while any modal is open, and `orbit.ts` does not listen for `bindings.execute`.
  - In free flight, pressing `Enter` (or `B` after rebinding) does not arm the burn and instead displays the confusing refusal **`Use the orbit planner in free flight`** — even though the pilot *is* in free flight with a valid planned burn.
- **Source lines:**
  - [`src/ui/bindings.ts:25`](../../../../src/ui/bindings.ts#L25) (`execute: 'Execute burn'`)
  - [`src/core/settings.ts:34`](../../../../src/core/settings.ts#L34) (`execute: 'Enter'`)
  - [`src/core/input.ts:23`](../../../../src/core/input.ts#L23) and [`src/core/input.ts:127-147`](../../../../src/core/input.ts#L127-L147) (modal suppresses `execute` binding)
  - [`src/flight/actions.ts:359-366`](../../../../src/flight/actions.ts#L359-L366) (rejects `execute` whenever `session.panel !== 'orbit'` with `'Use the orbit planner in free flight'`)
- **Evidence:** [settings-bindings.png](settings-bindings.png), [enter-in-flight.jpg](enter-in-flight.jpg)

---

### 2. Misleading · Main engine upgrade warning says "The guided Moon course assumes the stock engine" (backwards)

- **Severity:** Misleading
- **Frequency:** 2/2 tries
- **Steps to reproduce:**
  1. Start a fresh **Exploration · Earth** flight, scan Earth (`F`), and collect orbital dust (`C`).
  2. Open **Flights → Upgrades** and click **Review main engine** (Level 1).
  3. Read the confirmation dialog.
  4. Purchase **Main engine · Level 1**, close Upgrades, target **Moon**, and open **Orbit planner** (`M`) → **Moon course**.
  5. Close Orbit planner, open **Autopilot** (`Y`), and check **Fly to… → Moon**.
- **Expected:** The upgrade warning accurately identifies which Moon route requires the stock engine (the **manual** `Orbit → Moon course` precomputed burn drafts), while clarifying that **Autopilot → Fly to… → Moon** still works.
- **Actual:**
  - The upgrade confirmation says: **`The guided Moon course assumes the stock engine. Manual burns still work.`**
  - In the game, the exact opposite is true:
    - The **manual** Moon course (`Orbit → Moon course`, called *"manual Moon course"* in `orbit.ts:66`, `tutorial.ts:85`, and `README.md:173`) refuses to suggest burns after upgrading: **`Check propulsion — This course assumes the stock Sol engine and fuel budget. Plan manually.`**
    - The **guided** Moon trip (**Autopilot → Fly to… → Moon**) works normally with Main engine 1 (`Fly to Moon | Orbit at about 104 km · 4 days after departure`, **Engage** enabled).
  - A pilot planning to use Autopilot to reach the Moon is misled into thinking an engine upgrade breaks Autopilot's guided Moon trip.
- **Source lines:**
  - [`src/ui/upgrades.ts:46-47`](../../../../src/ui/upgrades.ts#L46-L47) (`'The guided Moon course assumes the stock engine. Manual burns still work.'`)
  - Compare with [`src/physics/lunarPlan.ts:235-244`](../../../../src/physics/lunarPlan.ts#L235-L244) and [`src/ui/orbit.ts:66-67`](../../../../src/ui/orbit.ts#L66-L67)
- **Evidence:** [upgrade-engine-review.png](upgrade-engine-review.png), [orbit-sol-engine.png](orbit-sol-engine.png)

---

### 3. Misleading · Orbit planner and Moon course still refer to the obsolete `"Sol flight"` / `"stock Sol engine"` name

- **Severity:** Misleading
- **Frequency:** 3/3 tries
- **Steps to reproduce:**
  1. Start a fresh **Exploration · Earth** flight, target **Moon**, open **Orbit planner** (`M`), and expand **Moon course**.
  2. Upgrade **Main engine** to Level 1, reopen **Orbit planner → Moon course** (or warp past the departure window).
  3. (Also visible after finishing the first-flight lesson in `Orbit planner` under **How to fly a manual Moon course**.)
- **Expected:** Instructions use the game's current flight mode name (**Exploration · Earth**) so a pilot knows which slot/start to choose in **Flights → New & saved flights**.
- **Actual:**
  - Fresh Moon course says: **`Fixed Sol window · Stock engine, full tank, 400 km start. Check the forecast.`**
  - Upgraded engine Moon course says: **`This course assumes the stock Sol engine and fuel budget. Plan manually.`**
  - Missed window (`lunarPlan.ts:43`) says: **`Allow time to turn before ignition. Plan manually or start a fresh Sol flight.`**
  - Lesson completion disclosure (`orbit.ts:67`) says: **`Start a fresh Sol flight with the stock engine and a full tank. This device keeps your previous Sol flight. Select Moon, then Orbit → Moon course.`**
  - Everywhere else in the UI (`flightMenu.ts`, `briefing.ts`, `saveDescription.ts`, `about.html`, `README.md:109`), the mode is called **Exploration · Earth** (README notes: *"Your former Sol Campaign flight is now Exploration · Earth."*). There is no **"Sol flight"** option in **New & saved flights**.
- **Source lines:**
  - [`src/ui/orbit.ts:67`](../../../../src/ui/orbit.ts#L67)
  - [`src/physics/lunarPlan.ts:32`](../../../../src/physics/lunarPlan.ts#L32), [`src/physics/lunarPlan.ts:43`](../../../../src/physics/lunarPlan.ts#L43), [`src/physics/lunarPlan.ts:121`](../../../../src/physics/lunarPlan.ts#L121), [`src/physics/lunarPlan.ts:127`](../../../../src/physics/lunarPlan.ts#L127), [`src/physics/lunarPlan.ts:139`](../../../../src/physics/lunarPlan.ts#L139), [`src/physics/lunarPlan.ts:242`](../../../../src/physics/lunarPlan.ts#L242)
- **Evidence:** [orbit-sol-engine.png](orbit-sol-engine.png)

---

### 4. Rough · Non-Canadian spelling `"Recenter camera"` in live HUD and Settings

- **Severity:** Rough (violates Canadian spelling rule and contradicts the rest of the game/docs)
- **Frequency:** 3/3 tries
- **Steps to reproduce:**
  1. Start any flight and inspect the recenter-camera button (`button.recenter`) tooltip/`aria-label` in the top HUD bar.
  2. Open **Settings** (`,`) → **Key bindings** and locate the `0` key binding.
- **Expected:** Canadian spelling **`Recentre camera`** (matching `README.md:133` *Recentre Camera*, `src/ui/settings.ts:74` *centre the sticks*, `src/ui/glass.ts:91` *Centre the exterior camera*, and `src/ui/portPanel.ts:110` *Centre the diamond*).
- **Actual:**
  - Top HUD button has `title="Recenter camera (0)"` and `aria-label="Recenter camera"`.
  - Settings → Key bindings lists **`Recenter camera`** (`0`).
- **Source lines:**
  - [`src/ui/index.ts:919`](../../../../src/ui/index.ts#L919)
  - [`src/ui/bindings.ts:33`](../../../../src/ui/bindings.ts#L33)
- **Evidence:** [settings-bindings.png](settings-bindings.png)

---

### 5. Rough · Non-Canadian verb spelling `"Practice landing on …?"` in Landing tab

- **Severity:** Rough (inconsistent Canadian spelling)
- **Frequency:** 2/2 tries
- **Steps to reproduce:**
  1. Open **Flights → New & saved flights → Landing**.
  2. Check the primary button label and click it to open the confirmation dialog.
- **Expected:** Consistent Canadian verb spelling **`Practise`** (as used on the homepage `public/about.html:277` *"practise a landing"* and `README.md:107` *"practise on 27 Solar System bodies"*).
- **Actual:** The button reads **`Practice landing`** and the confirmation heading asks **`Practice landing on Moon?`** (using the noun spelling *practice* as a verb).
- **Source lines:**
  - [`src/ui/flightMenu.ts:177`](../../../../src/ui/flightMenu.ts#L177)
  - [`src/ui/flightMenu.ts:785`](../../../../src/ui/flightMenu.ts#L785)

---

## Suspected (code-verified, not triggered in a live browser session)

1. **`Preserved copies` dialog refers to `Import & restore` even when accounts are configured (`src/ui/flightMenuPreserved.ts:45` vs. `src/ui/flightCloud.ts:84`):**
   - `flightMenuPreserved.ts:45` always says: *"Export a flight, then use **Import & restore** to open it."*
   - However, when accounts are configured (`player.configured === true`, as on `thegreatunknown.space`), `flightCloud.ts:84` labels that button **`Account & saves`** (not `Import & restore`), and the import action inside it is **`Import file`**. Not reproduced live because the local preview build runs without Clerk configuration.
2. **Inconsistent naming of `Landing controls` vs. `Landing` in `Two bearings` mission HUD cues (`src/core/missions.ts:36,39,43`, `src/ui/index.ts:111`, `src/ui/menus.ts:165`):**
   - In the **Flights** menu, the flight deck is named **`Landing controls`**, whereas **`Landing`** is a tab inside **Flights → New & saved flights** that starts a new Sandbox practice flight.
   - `bearingSteps` uses `Landing controls → Auto → Approach` in one string (`missions.ts:43`), but shortens it to `Landing → Rate → Zero rates`, `Landing → Cut · Coast to 4.5 km`, and `Landing → Approach` in `missions.ts:36,39` and `ui/index.ts:111`. Not reproduced live because it requires an aborted low-altitude `Two bearings` survey turn.
3. **Non-Canadian spelling `maneuver` in Earth Return refusal (`tools/flight/return-guidance/index.ts:326`):**
   - `finish('refused', 'Insufficient fuel reserve for this maneuver')` uses US `maneuver` instead of Canadian `manoeuvre`. Not reproduced live (requires exhausting fuel reserve during Earth Return descent).

---

## Preferences

- **Settings → Preferences → `Speech subtitles` (`When dialogue is available`) (`src/ui/settings.ts:20`):** The setting is persisted in `localStorage` and validated, but no audio or UI module reads `settings.subtitles` because the game currently has no spoken dialogue. The small note *"When dialogue is available"* prevents it from being an outright false claim, so this is a preference rather than a finding.
- **Minor README wording drifts vs. exact UI labels:**
  - `README.md:26,199` writes `Circularise` and `Fly the burn plan`; the Autopilot UI (`src/ui/autopilot.ts:44,48`) labels them **`Circularize`** (valid Canadian `-ize`) and **`Fly burn plan`** (while `titleOf` in `autopilotPrograms.ts:362` uses `Fly the burn plan`).
  - `README.md:306` writes `Pulsar (toggle Field lines)`; the Observatory button (`src/observatory/pulsar.ts:59`) is **`Highlight field lines`**.
- **Developer jargon `"next tick"` / `"next flight tick"` in Upgrade confirmation (`src/ui/upgrades.ts:39-40`):** Mentions *"From the next tick, the same thrust uses less fuel"* and *"From the next flight tick, each kg absorbs more heat."* Accurate, but `"tick"` is simulation jargon.

---

## Coverage

### Checked (code + running game on Boat `bx_jk5gy9n5`)
- Homepage (`public/about.html`, `public/home-session.js`) and Privacy policy (`public/privacy.html`): links, launch labels, save/export/delete menu paths.
- Briefing (`src/cloud/briefing.ts`, `src/cloud/account.ts`, `src/cloud/transferDialog.ts`): mode/start selection, seed validation, guest vs. account copy.
- HUD, menus, Settings, Key bindings, and Gamepad reference (`src/ui/glass.ts`, `src/ui/index.ts`, `src/ui/menus.ts`, `src/ui/controls.ts`, `src/ui/bindings.ts`, `src/ui/settings.ts`, `src/core/settings.ts`, `src/core/input.ts`, `src/core/input-pads.ts`).
- Orbit planner, Moon course, and First flight tutorial (`src/ui/orbit.ts`, `src/ui/lunarDraft.ts`, `src/physics/lunarPlan.ts`, `src/ui/lesson.ts`, `src/game/tutorial.ts`).
- Autopilot and fuel/jump reserve warnings (`src/ui/autopilot.ts`, `src/ui/autopilotPrograms.ts`, `src/ui/jumpReserve.ts`).
- Flights menu, Landing practice (verified all 27 Solar System worlds match `README.md`), Preserved copies, and Recovery dialogs (`src/ui/flightMenu.ts`, `src/ui/flightMenuPreserved.ts`, `src/ui/flightMenuRecovery.ts`, `src/ui/flightCloud.ts`, `src/ui/chooseFlight.ts`, `src/ui/saveDescription.ts`, `src/ui/locationNotice.ts`).
- Flight journal & Upgrades (`src/ui/journal.ts`, `src/ui/codex.ts`, `src/ui/upgrades.ts`, `src/ship/burn.ts`, `src/ship/thermal.ts`, `src/game/payload.ts`).
- Landing deck, Surface expedition & Field log (`src/ui/landing.ts`, `src/ui/landingRisk.ts`, `src/ui/expedition.ts`, `src/ui/expeditionLog.ts`, `src/core/field.ts`).
- Stations & Missions (`src/ui/portPanel.ts`, `src/core/ports.ts`, `src/ui/missionPanel.ts`, `src/core/missions.ts`, `src/game/missionBrief.ts`, `src/game/guide.ts`, `src/game/campaignHint.ts`, `src/ui/surveyGuidance/index.ts`).
- Galaxy Atlas, Observatory (verified all 8 targets), Photograph, and Earth Return entry (`src/ui/atlas.ts`, `src/ui/atlas/browse.ts`, `src/ui/atlas/travel.ts`, `src/ui/observatory/index.ts`, `src/ui/photo.ts`, `src/ui/photoControls.ts`, `tools/flight/`).
- Automated Canadian-spelling and placeholder-wording scan across `public/`, `README.md`, `src/`, and `tools/flight/`.

### Not exercised live
- Signed-in Clerk account flows (`account.ts`, `transferDialog.ts`, configured-account `Account & saves` dialog) — verified by code inspection only because local preview has no Clerk configuration.
- Deep campaign / mid-descent refusal states (e.g. `Two bearings` aborted turn cues, Earth Return low-fuel refusal, Stormwatch/Shepherd transfer refusals) — verified by code inspection only.
