# R07 Handoff · Wording, Canadian Spelling, Text-Only Zoom & Crash Retry Copy

- **Base commit:** `891ea1cc` (on branch `t3/m03-neon-new-pilot-on-a-phone`)
- **Boat sandbox:** `bx_5tez3ume` (stopped after verification)
- **Scope:** M10.2, M10.3, M10.4, M10 suspicions, M06.2 (briefing, account, transfer dialog), M12.2

## What changed

1. **M10.2 · Main engine upgrade warning (`src/ui/upgrades.ts`)**
   - Replaced `'The guided Moon course assumes the stock engine. Manual burns still work.'` with `'The manual Orbit → Moon course assumes the stock engine. Autopilot → Fly to… → Moon still works.'`.
   - Added assertion in `tests/e2e/journal.spec.ts`.

2. **M10.3 · Retired "Sol flight" / "stock Sol engine" names (`src/physics/lunarPlan.ts`, `src/ui/orbit.ts`)**
   - Replaced all six `"Sol"` course/flight/engine/window/orbit strings in `src/physics/lunarPlan.ts` and the manual Moon course disclosure in `src/ui/orbit.ts:67` with **`Exploration · Earth`**.
   - Verified the disclosure instructions against real behaviour: starting a fresh `Exploration · Earth` flight uses the stock engine and full tank, keeps the previous `Exploration · Earth` flight on this device (until progress is made, and as a local backup afterwards), and selecting Moon opens `Orbit → Moon course`.
   - Added assertions in `tests/m6-lunar-plan/course.test.ts` and updated `tests/m6-onboarding/burn.pw.ts`.

3. **M10.4 · Canadian spelling `"Recentre camera"` (`src/ui/bindings.ts`, `src/ui/index.ts`)**
   - Updated player-visible and spoken labels from `'Recenter camera'` to `'Recentre camera'` in Settings key bindings and the HUD recenter button (`aria-label` and `title`).
   - Left all identifiers, stored keys (`recenter`), and CSS class names (`.recenter`) untouched.
   - Updated `tests/e2e/camera-recenter.spec.ts`, `tests/e2e/target-view.spec.ts`, and `tests/m6-onboarding/burn.pw.ts`.

4. **M10 suspicions (all three confirmed and fixed)**
   - **Preserved copies dialog (`src/ui/flightMenuPreserved.ts`, `src/ui/flightMenu.ts`)**: Passed `transfers?.player.configured ? 'Account & saves' : 'Import & restore'` into `preservedDialog` so the copy matches the live button label when accounts are configured, while keeping `'Import & restore'` when accounts are not configured. Added coverage in `tests/e2e/flight-menu-preserved.spec.ts`.
   - **Landing controls cues (`src/core/missions.ts`, `src/ui/index.ts`)**: Updated `bearingSteps.slow` (`'Landing controls → Zero rates'`), `bearingSteps.coastFromFlight` (`'Landing controls → Cut · 4.5 km'`), and `landingStep()` (`'Landing controls → Approach'`) to name **`Landing controls`** consistently while staying within the 48-character phone HUD budget (`Impact risk · ...` is 41–45 chars). Updated `src/game/missionBrief.test.ts`, `tests/surfaceSurvey.test.ts`, and `tests/e2e/manual-coast.spec.ts`.
   - **Earth Return refusal (`tools/flight/return-guidance/index.ts:326`)**: Changed `'Insufficient fuel reserve for this maneuver'` to Canadian `'Insufficient fuel reserve for this manoeuvre'`.

5. **M06.2 · 200% browser text-only zoom (`src/cloud/briefing.css`, `src/cloud/account.css`, `src/cloud/transferDialog.css`)**
   - Converted hardcoded `px` font sizes to exact `rem` equivalents (`N / 16`), converted fixed box widths (`max-width` on account page, `width` on transfer dialog) to `rem`, added `flex-wrap: wrap` on `.galaxy` and `overflow-wrap: break-word` on briefing `h1`.
   - Verified **zero pixel movement** at default 100% size across `1366×768`, `390×844`, and `360×640` (`100% DIFFS: []` across all measured element rects and font sizes).
   - Verified **2.00× text scaling** (and `48px → 64px` for clamped desktop briefing `h1`) with **0 px horizontal overflow** at 200% text size on all three viewports.
   - Added 200% zoom E2E tests in `tests/e2e/first-flight.spec.ts` and `tests/e2e/browser-transfer.spec.ts`.

   Before / after 200% text-size captures at `390×844`:
   - Briefing: [before](briefing-390-200-before.png) · [after](briefing-390-200-after.png)
   - Account: [before](account-390-200-before.png) · [after](account-390-200-after.png)
   - Transfer dialog: [before](transfer-390-200-before.png) · [after](transfer-390-200-after.png)

6. **M12.2 · Crash screen `Try again` note (`src/ui/flightMenu.ts`, `src/flight/journeyPanels.ts`)**
   - Added an optional `retryNote` parameter to `createFlightEnd` so practice landings (`passage.retry.approach`) and shared landing links (`passage.retry.spot.site`) display `'Restart this <Body> landing at the same site.'` (or `'Restart this landing at the same site.'` if on another body) instead of `'Restart Sandbox with a fresh ship and journal.'`.
   - Verified Earth Return (runs its own recovery panel; if crashing in `sol` mode uses ordinary Exploration · Earth restart) and ordinary restarts keep `'Restart <Mode> with a fresh ship and journal.'`.
   - Verified the conditional save backup note (`Restore previous local save...` / `Restore saved retry...`) stays accurate for all cases because `retryFlight` calls `autosave.protectExisting` and sets `preview: true` / `replacing: true` / `retry: true` whenever a save exists in that mode slot.
   - Added unit and browser tests in `tests/flightResume.test.ts` and `tests/e2e/flight-menu.spec.ts`.

## Verification results

### Failing reproduction before fixes (on Boat `bx_5tez3ume`)
- `vitest run tests/m6-lunar-plan/course.test.ts src/game/missionBrief.test.ts tests/flightResume.test.ts`: **6 failed** (confirming M10.3 `Sol` strings, M10 `Landing → Rate → Zero rates`, and M12.2 missing `retryNote`).
- Baseline zoom metrics at `200%` text size confirmed briefing (`h1 48px→48px`, `p 16px→16px`), account (`h1 28px→28px`, `p 16px→16px`), and transfer dialog (`h2 24px→24px`, `p 16px→16px`) stayed at `1.00×`.

### Passing checks after fixes (on Boat `bx_5tez3ume`)
- `pnpm run build` (`tsc --noEmit && tsc -p tsconfig.worker.json && tsc -p tsconfig.node.json && vite build`): **PASS**
- `pnpm run lint` (`eslint . --max-warnings 0`): **PASS**
- `pnpm exec prettier --check` on all changed files: **PASS** (after formatting 3 files)
- Unit tests (`vitest run tests/m6-lunar-plan/course.test.ts src/game/missionBrief.test.ts tests/surfaceSurvey.test.ts tests/flightResume.test.ts src/ui/bindings.test.ts`): **5 files, 183 passed, 0 failed**
- Before/after zoom check (`1366×768`, `390×844`, `360×640`): **0 diffs at 100%**, **0 px horizontal overflow at 200%**, all text scales cleanly.
- E2E specs in **Chromium and WebKit** (`first-flight`, `browser-transfer`, `flight-menu`, `flight-menu-preserved`, `crash`, `practice-landing`, `camera-recenter`, `orbit-lesson`, `journal`): **233 passed, 1 skipped (pre-existing WebKit skip in `browser-transfer.spec.ts:1859`), 0 failed**.

## Remaining risks

- `tests/e2e/manual-coast.spec.ts` and `tests/m6-onboarding/burn.pw.ts` were updated to match the new `Landing controls → …`, `Recentre camera`, and `Exploration · Earth` copy; their underlying logic was verified by `missionBrief.test.ts`, `surfaceSurvey.test.ts`, `camera-recenter.spec.ts`, and `orbit-lesson.spec.ts`, though `manual-coast.spec.ts` and `burn.pw.ts` themselves were not run in this pass.
- `src/game/missionBearing.ts:91` still constructs `'Landing → ' + bearingSteps.coastFree` (out of R07 scope — mission files other than `src/core/missions.ts` lines named in the card belong to R03).
- `tools/flight/return-guidance/index.ts:326` (`'Insufficient fuel reserve for this manoeuvre'`) was checked by typecheck, build, and lint; the low-fuel descent refusal path itself was not executed in a live Earth Return simulation.
