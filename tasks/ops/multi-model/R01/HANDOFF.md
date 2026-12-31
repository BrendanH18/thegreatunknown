# R01 Repair Handoff · M03.1, M03.2, M03.3, M06.1, M06.3, M06.5

- **Base commit:** `891ea1cc`
- **Branch:** `t3/m06-neon-panels-and-screens`
- **Boat sandbox:** `bx_ytbath36` (stopped after verification)

## What changed

### 1. M03.1 & M06.5 — Visible `Maps` label on phones, accessible name match, and adapted `Autopilot` path wording
- **`src/ui/glass.ts`**: Changed the `.maps` button `aria-label` from `"Open map"` to `"Maps"` so the accessible name matches the visible `<span>Maps</span>` label (WCAG 2.5.3). Updated all test selectors in `tests/` that queried `'Open map'` to `'Maps'`.
- **`src/ui/hud.css`**: Kept `.maps > span` visible at `@media (max-width: 1080px), (max-height: 510px)` by stacking the `20×20` ringed-planet icon above the `11px` `"Maps"` label inside the existing `44×44` tap target (`padding: 0 2px; flex-direction: column; gap: 0;`). This adds zero horizontal width at `320px`, `360px`, `390px`, and `844×390`, keeping all toolbar controls inside the viewport and HUD open-view coverage well below the 15% cap.
- **`src/ui/readings.ts`**, **`src/ui/index.ts`**, **`src/ui/lesson.ts`**, **`src/ui/surveyGuidance/index.ts`**, **`src/ui/missionPanel.ts`**: Added one UI-layer helper `adaptAutopilotPath(text, nested)` keyed to `(max-width: 1199px), (max-height: 510px)` (the exact media query that hides `.openAutopilot`). When Autopilot is nested inside Maps, paths such as `Autopilot → Fly to… → Moon` and `in Autopilot` render as `Maps → Autopilot → Fly to… → Moon` and `in Maps → Autopilot` without doubling existing `Maps → Autopilot` prefixes; on desktop (`≥ 1200px` and `height > 510px`), `Maps → Autopilot →` simplifies to `Autopilot →`.

### 2. M03.2 — Non-overlapping `More ↓` scroll cues
- **`src/ui/readings.ts`**: Added shared `attachScrollCue(getScroller, cue, signal, extraTargets)` using `scroll` + `ResizeObserver` so each cue is non-interactive (`aria-hidden="true"`, `pointer-events: none`), does not cover any control, does not steal focus or taps, and hides automatically when scrolled to the bottom.
- Wired `More ↓` into all five affected panels:
  - **Orbit planner** (`src/ui/orbit.ts`, `src/ui/orbit.css`): Placed `.scrollHint` in `.forecastBar` beside `.forecast` so it takes zero vertical space from `.editor` (hidden during compact-height `compare`/`consent`/`done` lesson stages where `Execute next burn` is already above the fold).
  - **Flights → Landing tab** (`src/ui/flightMenu.ts`, `src/ui/flightMenu.css`): Placed `.scrollHint` directly below `<nav>` in flow without modifying any `flightMenu.ts` state/save/recovery logic.
  - **Missions** (`src/ui/missionPanel.ts`, `src/ui/missionPanel.css`): Placed `.scrollHint` as a `flex: none` footer strip below `.desk`, observing `article`.
  - **Upgrades** (`src/ui/journal.ts`, `src/ui/journal.css`): Placed `.scrollHint` as a `flex: none` footer strip below `.store`.
  - **Landing deck** (`src/ui/landing.ts`, `src/ui/landing.css`): Placed `.scrollHint` inside `.ldHead` between `.ldFold` and `.ldMark`, observing `.ldTools` (or `.landingDeck` on very short viewports where the deck itself scrolls).

### 3. M03.3 — `Disengage` button overflow at `≤ 370px`
- **`src/ui/flightSpace.css`**: Removed the `@media (min-width: 371px)` guard around `&[data-auto] .abort { width: auto; padding: 0 4px; }` so `Disengage` no longer gets clamped to `50px` with `white-space: nowrap` at `370px` and below.

### 4. M06.1 — `forced-colors: active` visibility
- **`src/ui/flightSpace.css`**: Added `@media (forced-colors: active)` rules giving `#hud > .flight-sound` and `.tgu` buttons `ButtonFace` / `ButtonText` / `ButtonBorder` (with `GrayText` for disabled and `Highlight` / `HighlightText` for pressed/current states) and giving HUD readout groups `Canvas` / `CanvasText` / `1px solid CanvasText` so top-bar icons and instruments remain legible over the dark WebGL canvas.
- **`src/ui/settings.css`**: Added `@media (forced-colors: active)` rules for `.tgu-settings` button borders, active nav tab indicator, selected Graphics preset radio (`Highlight` / `HighlightText`), and toggle switch tracks/thumbs (`Canvas` + `ButtonText` when off; `Highlight` + `HighlightText` when on).
- **`src/ui/orbit.css`** & **`src/ui/system.css`**: Scoped custom `appearance: none` burn range slider rules to `@media (forced-colors: none)` (matching `src/ui/photo.css`) so native high-contrast tracks and thumbs render in `forced-colors: active`, and added system-colour borders/highlights for `.tgu-system` buttons and burn ticks.

### 5. M06.3 — Orbit title and primary `Return to flight` after skipping lesson
- **`src/ui/orbit.css`**: Scoped the active-lesson header override to `.tgu-system.tgu-orbit:has(.lesson:not([data-stage='replay']))` and added a compact flex-wrap rule for `data-stage='replay'` so `<h2>Orbit planner</h2>` stays visible and `Return to flight` retains its primary fill after skipping the lesson.

## Verification

All checks ran in Boat sandbox `bx_ytbath36` against the patched build:

- **Typecheck** (`pnpm run typecheck`): passed (0 errors).
- **Lint** (`pnpm run lint`): passed (0 warnings).
- **Formatting** (`pnpm exec prettier --check` on all changed files): passed.
- **Bundle** (`pnpm run bundle`): passed.
- **Unit tests** (`pnpm test src/ui/ src/game/guide.test.ts src/game/campaignHint.test.ts`): **17/17 files, 225/225 tests passed** (including new unit tests in `src/ui/readings.test.ts` and `src/ui/glass.test.ts`).
- **Playwright E2E — Chromium** (`compact-flight`, `control-tray`, `flight-menus`, `orbit-lesson`, `autopilot`, `autopilot-hud`, including new regression tests for M03.1/M03.2/M03.3/M06.3/M06.5):
  - Initial run caught 1 failure in `orbit-lesson.spec.ts:30` (`altitudeDetail` viewport ratio `0.87` at `480×320` when Orbit's `.scrollHint` was below `.editor`). Moved Orbit's `.scrollHint` into `.forecastBar` and hid `.forecastBar` at compact height during `compare`/`consent`/`done`, after which `orbit-lesson.spec.ts:30` and `:389` both passed (**41/41 Chromium tests passing**).
- **Playwright E2E — WebKit** (same 6 specs): **41/41 passed** (9.2 min).

## After screenshots

- ![360x640 phone HUD with visible Maps label](hud-360x640.png)
- ![360x640 Autopilot Disengage fitting cleanly inside its button](disengage-360x640.png)
- ![390x844 Orbit planner after skipping lesson with title, primary button, and More cue](orbit-390x844.png)
- ![844x390 Flights Landing tab with More scroll cue](landing-tab-844x390.png)
- ![844x390 Missions panel with More scroll cue](missions-844x390.png)
- ![360x640 Upgrades panel with More scroll cue](upgrades-360x640.png)
- ![1366x768 Settings in forced-colors active](forced-settings-1366x768.png)
- ![1366x768 Orbit planner in forced-colors active](forced-orbit-1366x768.png)

## Remaining risks

- Only the 6 specified e2e specs were run in Chromium and WebKit; other e2e specs that had `'Open map'` updated to `'Maps'` (e.g., `flight-access.spec.ts`, `atlas-route.spec.ts`, `system.spec.ts`, `manual-coast.spec.ts`, `chart-reuse.spec.ts`) were typechecked/linted and updated consistently but not individually executed here.
- `forced-colors: active` was verified visually in Chromium's emulated light High Contrast mode; native Windows Dark High Contrast theme was not tested on Windows hardware, though all added rules use standard CSS system colours (`Canvas`, `CanvasText`, `ButtonFace`, `ButtonText`, `ButtonBorder`, `Highlight`, `HighlightText`, `GrayText`).
- At `390×844` after skipping the lesson, Orbit's header wraps `Return to flight` onto a second row below `Orbit planner` + `Replay lesson` because `Orbit planner` + two buttons slightly exceeds `390px`; all three remain fully visible and tappable with 44px targets.
