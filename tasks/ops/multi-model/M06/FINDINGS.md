# M06 · Visual, Layout, Accessibility & Art Direction Review

- **Build:** `891ea1cc` (built static output at `~/tgu/dist`, served via `pnpm run preview` on port `4173` and `tools/host.ts` with test Clerk fixture for `/account` and account-enabled `/`)
- **Environment:** Boat sandbox `bx_u39ub5pn` (Linux amd64, Playwright `1.66.0` Chromium, software rendering / SwiftShader, low detail preset `scale: 0.5`). Per `tasks/ops/multi-model.md`, software-rendering frame rates are not reported as defects; layout bounds, computed styles, and rendered pixels are real.
- **Viewports checked:** `1920×1080`, `1366×768`, `820×1180` (touch), `390×844` (touch), `844×390` (touch), plus `683×384` (200% full-page zoom equivalent of `1366×768`), 200% browser text-only zoom (`html { font-size: 200% }`), `prefers-reduced-motion: reduce`, `forced-colors: active`, and keyboard-only Tab focus order.

---

## Confirmed findings

Ordered by harm to the player. Every finding below was reproduced on the running build with element bounds / computed styles and screenshots.

### 1. [Broken / Accessibility] High Contrast (`forced-colors: active`) makes Flight HUD icon buttons, Settings toggle states, and Orbit planner sliders invisible

- **Severity:** High (blocks core flight controls, settings toggles, and burn-planning sliders for Windows High Contrast / forced-colors users)
- **Reproducibility:** 2/2 runs in Chromium with `forcedColors: 'active'` at `1366×768`
- **Steps to reproduce:**
  1. Launch Chromium with `forcedColors: 'active'` (Windows High Contrast light theme equivalent) at `1366×768`.
  2. Open `/play?mode=sol`, dismiss the sound prompt (`Fly silent`), and observe the active flight HUD.
  3. Open **Settings** (`.settings`) and observe the three toggle switches (`Colour-safe palette`, `Reduce motion`, `Speech subtitles`) and `Graphics preset` radios.
  4. Close Settings, open **Maps → Orbit**, and observe the `T+ (s)`, `Prograde`, `Normal`, and `Radial` range sliders on the right panel.
- **Expected:** Every interactive control, its icon, its selected/checked state, and its slider track/thumb remain clearly distinguishable from the background in `forced-colors: active`.
- **Actual:**
  1. **Flight HUD top-bar icon buttons vanish against space** ([hud-forced-colors-1366.jpg](hud-forced-colors-1366.jpg)): `.slower`, `.faster`, `.cycleView`, `.recenter`, `.openAutopilot`, `.maps`, `.settings`, and `.pause` all compute to `background-color: rgba(255, 255, 255, 0)` and `border: 0px none`, with `color` / SVG `stroke` forced to `rgb(0, 0, 0)` (or `rgb(96, 0, 0)` for disabled `.slower`). Drawn directly over the dark WebGL `#space` canvas, the **Time Warp `«`/`»`**, **Recenter**, **Pause**, and top-bar icons become black-on-black and invisible. Only `.flights` (`background: rgb(255, 255, 255); border: 1px solid rgb(0, 0, 0)`) and whichever button currently has focus remain legible.
  2. **Settings toggle switches lose their thumb and on/off state** ([settings-forced-colors-1366.png](settings-forced-colors-1366.png)): All three switches (`Colour-safe palette`, `Reduce motion`, and the enabled `Speech subtitles`) render as identical empty white pill outlines because the thumb (`i::before`) relies solely on `background` with no border, which `forced-colors: active` overrides to `Canvas`. Similarly, `Graphics preset` (`Low` selected) loses its selection box border and `Done` loses its button border.
  3. **Orbit planner range sliders disappear completely** ([orbit-forced-colors-1366.png](orbit-forced-colors-1366.png)): All four burn sliders (`T+ (s)`, `Prograde`, `Normal`, `Radial`) are completely invisible because `appearance: none`, `border: none`, and `background: linear-gradient(...)` on the track and `background: var(--accent)` without a border on the thumb are stripped by `forced-colors: active`. The `2000 km` canvas scale bar also drops to faint pale cyan on white.
- **Source lines responsible:**
  - `src/ui/flightSpace.css:3-12` and `src/ui/flightSpace.css:607-609` (transparent button backgrounds/borders with no `@media (forced-colors: active)` fallback; only `src/ui/photo.css:195` handles `forced-colors` anywhere in `src/`)
  - `src/ui/settings.css:244-265` (`i::before` toggle thumb uses `background` only, no border or `forced-color-adjust` / system color border)
  - `src/ui/orbit.css:193-216` (`input[type='range']` uses `appearance: none; border: none; background: linear-gradient(...)` and borderless thumbs)

---

### 2. [Rough / Accessibility] Browser text-only zoom (200%) does not scale the Briefing, Account page, or any in-game HUD or panel

- **Severity:** Medium–High (fails WCAG 1.4.4 Resize Text for users relying on browser default font size / text-only zoom; inconsistent with the homepage and privacy page which do scale)
- **Reproducibility:** 2/2 runs at `1366×768` and `390×844`
- **Steps to reproduce:**
  1. Open `/` (homepage), `/privacy`, `/account`, `/play` (first-time guest briefing), and `/play?mode=sol` (active flight HUD).
  2. Set browser root text size to 200% (`document.documentElement.style.fontSize = '200%'`, matching browser Settings → Font size = Very Large / 32 px or Firefox/Safari text-only zoom).
  3. Compare computed `font-size` before and after.
- **Expected:** Text scales toward 200% across the whole application, consistent with `/` and `/privacy`.
- **Actual:**
  - `/` (`public/home.css`) scales properly: `p` `12.48px → 24.96px` (**2.00×**), `a` `20px → 40px` (**2.00×**) ([home-text-zoom-200-390.png](home-text-zoom-200-390.png)).
  - `/privacy` (`public/pilot.css`) scales properly: `h2` `22px → 44px` (**2.00×**), `p` `13px → 26px` (**2.00×**).
  - `/play` briefing (`src/cloud/briefing.css`) does **not** scale at all: `h1` `48px → 48px` (**1.00×**), `p` `16px → 16px` (**1.00×**), `button` `16px → 16px` (**1.00×**) ([briefing-text-zoom-200-390.png](briefing-text-zoom-200-390.png)).
  - `/account` (`src/cloud/account.css`) does **not** scale (all body/button sizes hardcoded in `px`).
  - `/play?mode=sol` HUD and dialogs (`src/ui/*.css`) do **not** scale at all: `.flights` `14px → 14px` (**1.00×**), `.speed` `30.05px → 30.05px` (**1.00×**), `.entry` `14px → 14px` (**1.00×**), `.mission` `17px → 17px` (**1.00×**).
  - Note: Full-page 200% zoom (tested at `683×384` CSS viewport) **does** scale everything cleanly with zero overlaps or overflow.
- **Source lines responsible:**
  - `src/cloud/briefing.css:42,54,81,121,169,213,282,299,303` (hardcoded `px` font sizes)
  - `src/cloud/account.css:33,45,110,150` and `src/cloud/transferDialog.css:38,72` (hardcoded `px` font sizes)
  - `src/ui/*.css` (`372` hardcoded `font-size: ...px` declarations vs `7` `rem`/`em` declarations)

---

### 3. [Rough] Orbit planner hides its own title (`Orbit planner`) and dims `Return to flight` on compact/tablet viewports even after the lesson is skipped

- **Severity:** Medium (disorienting blank header left side on phones, landscape phones, and tablets; `Return to flight` loses primary-button emphasis even when no lesson is running)
- **Reproducibility:** 4/4 runs across `820×1180`, `390×844`, `844×390`, and `1366×768` (dimmed button at `1366×768`, hidden title + dimmed button at `≤ 1110px` wide or `≤ 740px` tall)
- **Steps to reproduce:**
  1. Open `/play?mode=sol` at `390×844` (or `820×1180` / `844×390`).
  2. Click `Fly silent`, then click `Skip` on the lesson offer (leaving only the `Replay lesson` button).
  3. Open **Maps → Orbit**.
  4. Inspect the `<header>` of the Orbit planner dialog.
- **Expected:** When no lesson banner is active, the `<h2>Orbit planner</h2>` heading stays visible on the left of the header and `Return to flight` retains its normal primary styling (matching Autopilot, System chart, and Galaxy atlas).
- **Actual:** At `390×844`, `header h2` computes to `display: none` (`rect: [0, 0, 0, 0]`), leaving the entire left half of the header empty beside `Replay lesson` and `Return to flight` ([orbit-missing-title-390.png](orbit-missing-title-390.png)). On all viewports including `1366×768`, `Return to flight` is dimmed to dark `#162d42` instead of the cyan primary fill used by Autopilot, System chart, and Galaxy atlas, because `:has(.lesson)` and `:has(.lesson button:not([hidden], .lessonSkip))` still match the `Replay lesson` button.
- **Source lines responsible:**
  - `src/ui/orbit.css:646-671` (`.tgu-system.tgu-orbit:has(.lesson)` hides `header h2` at `@media (max-width: 1110px), (max-height: 740px)` and dims `header > button` whenever `.lesson` contains any non-skip visible button, without excluding `data-stage="replay"`).

---

### 4. [Rough / Art Direction] Transparent HUD instruments (`300 K · Vacuum` entry readout and `TIME WARP 1×`) lose legibility over bright sunlit limbs, cockpit struts, and lunar regolith

- **Severity:** Low–Medium (breaks `docs/ART_DIRECTION.md`: *"Instruments must read in full daylight and against space"* / *"text that disappears over a bright planet"*)
- **Reproducibility:** 5/5 runs across Chase, Cockpit, and Moon hover views
- **Steps to reproduce:**
  1. Open `/play?mode=sol` at `1366×768` or `1920×1080`, switch to **Cockpit** view (`v` or `.cycleView`), and observe the bottom-center `300 K · Vacuum / Shield 24.0 kg · Hull 100%` readout over Earth's sunlit limb and the top-center `TIME WARP 1×` readout over the upper metallic cockpit strut ([hud-cockpit-entry-backdrop-1366.png](hud-cockpit-entry-backdrop-1366.png)).
  2. Open **Flights → New & saved flights → Landing → Practice landing → Start flight** at `390×844` and observe `TIME WARP 1×` (`«` / `»`) over the bright sunlit Moon regolith ([landing-hover-390.png](landing-hover-390.png)).
- **Expected:** Translucent dark backplates (like the `.controls`, `.flights`, and landing-mode `.entry` cards) keep HUD instruments readable against bright sunlit surfaces and cockpit geometry.
- **Actual:**
  - In Cockpit view ([hud-cockpit-entry-backdrop-1366.png](hud-cockpit-entry-backdrop-1366.png)), `300 K · Vacuum · Shield 24.0 kg · Hull 100%` sits directly on Earth's bright sunlit atmospheric limb with no dark backplate (whereas when Landing controls open, the same `.entry` block gets `#09192af5` background and is immediately crisp), and `TIME WARP 1×` sits directly across the bright cockpit frame bar.
  - Over the sunlit Moon at `390×844` ([landing-hover-390.png](landing-hover-390.png)), `TIME WARP 1×` and its `«` / `»` arrows have no dark pill behind them — only a 1 px dark text shadow — reducing contrast against bright regolith.
- **Source lines responsible:**
  - `src/ui/flightSpace.css:3-12` and `src/ui/flightSpace.css:16-33` (removes HUD backplates in active flight and relies on a 1 px `--outline` text-shadow/drop-shadow)

---

### 5. [Rough / Accessibility] `Maps` button `aria-label` ("Open map") does not match its visible label ("Maps")

- **Severity:** Low (violates WCAG 2.5.3 Label in Name; voice-control users saying "Click Maps" fail to match `aria-label="Open map"`)
- **Reproducibility:** 5/5 viewports (`1920×1080`, `1366×768`, `820×1180`, `390×844`, `844×390`)
- **Steps to reproduce:**
  1. Open `/play?mode=sol` and inspect the `.maps` button in the top HUD bar.
  2. Compare its visible label (`<span>Maps</span>`) with its accessible name (`aria-label="Open map"`).
- **Expected:** Accessible name contains the visible text `"Maps"` (e.g. `aria-label="Maps"` or omitting `aria-label` when the visible `<span>Maps</span>` is shown).
- **Actual:** `button.maps` has visible text `"Maps"` and `aria-label="Open map"`, so `getByRole('button', { name: 'Maps', exact: true })` cannot locate it and speech-input users targeting "Maps" miss it.
- **Source lines responsible:**
  - `src/ui/glass.ts:52` (`<button class="maps" aria-haspopup="dialog" aria-label="Open map" ...><span>Maps</span></button>`)

---

## Suspected

None. Every issue initially flagged by automated checks was either confirmed above or disproved on recheck:
- **Disproved:** Initial automated overlap on `/privacy` (`a` vs `a`) was caused by `getBoundingClientRect()` on multi-line inline links; rechecking with `getClientRects()` confirmed zero visual overlap.
- **Disproved:** Initial automated overlap on `Autopilot` at `390×844` (`summary [How it flies]` vs `button.engage`) was an un-scrolled element below the scroll fold behind the sticky footer; scrolling the program list (`scrollTop = 136`) moved `How it flies` cleanly above `Engage` (`y: 644..688` vs `y: 768..814`) with a clean hit-test.
- **Disproved:** Briefing footer links at `844×390` (`About the game`, `Privacy policy`) sit at `y: 365..410`, and `document.documentElement` scrolls cleanly (`scrollHeight: 424`, `clientHeight: 390`, `overflow-y: auto`).

---

## Preferences

1. **Inconsistent naming for maps across picker, headings, and Gamepad reference:**
   - The `Maps` picker lists `Orbit`, `System`, `Galaxy`, `Autopilot`; their dialog headings read `Orbit planner`, `System chart`, `Galaxy atlas`, `Autopilot`; `Settings → Key bindings` and `Settings → Gamepad` (`src/ui/bindings.ts:28`, `src/ui/settings.ts:92`) call Orbit `Orbit map`.
2. **Inconsistent dismiss button labels and emphasis across dialogs:**
   - `Autopilot`, `System chart`, and `Galaxy atlas` use a bright cyan primary `Return to flight` button; `Orbit planner` (when `Replay lesson` is present), `Flight journal`, and `New & saved flights` use a dark outlined `Return to flight`; `Missions` uses a dark outlined `Back to flight` (`src/ui/missionPanel.ts:14`); `Settings` uses an amber primary `Done`; `Space stations` and `Observatory` use an `×` icon button.
3. **US spelling `Circularize` in Autopilot vs Canadian spelling elsewhere:**
   - `src/ui/autopilot.ts:42` and `src/ui/autopilotPrograms.ts:401` use `Circularize` (US spelling), whereas `AGENTS.md` specifies Canadian spelling and adjacent copy uses `centre`, `colour`, `disc`, `metres`.

---

## Coverage

### Screens & panels audited across all 5 viewports (`1920×1080`, `1366×768`, `820×1180`, `390×844`, `844×390`)
- **Static & account pages:** Homepage (`/`, both guest and account-enabled via `tools/host.ts`), Privacy policy (`/privacy`), Account page (`/account`, signed out and signed in via test Clerk fixture), First-flight Briefing (`/play`).
- **Active flight views:** Flight HUD (Chase & Cockpit), Steering Controls tray, Landing deck (Moon hover & landed), On-foot view (Moon EVA).
- **Menus & panels:** Orbit planner, Autopilot, System chart, Galaxy atlas, Flights picker, New & saved flights, Missions, Flight journal, Ship upgrades, Space stations (Meridian), Settings (`Preferences`, `Key bindings`, `Gamepad`), Photo mode, Observatory (Black hole).

### HUD open-view coverage (`docs/ART_DIRECTION.md` ≤ 15% cap)
Measured in active flight (all drawers closed, sound prompt & lesson offer dismissed, transparent PNG alpha ≥ 1 pixel count):
| Viewport | Chase HUD occupied | Cockpit HUD occupied | Budget (≤ 15%) |
| --- | --- | --- | --- |
| `1920×1080` | `2.83%` | `3.49%` | Pass |
| `1366×768` | `5.50%` | `6.80%` | Pass |
| `820×1180` | `4.81%` | `4.81%` | Pass |
| `390×844` | `7.88%` | `7.87%` | Pass |
| `844×390` | `7.89%` | `7.89%` | Pass |

### Art direction, accessibility & layout checks
- **Art direction:** Verified Earth's lit terminator, ship metallic silhouette and lighting, Observatory black hole Doppler beaming and accretion disk structure, Meridian station framing, Moon cratered regolith, crisp lander/astronaut shadows, continuous horizon, and pad contact — no blown highlights, black ships, planet seams, or sky through the ground observed.
- **Reduced motion:** Verified `prefers-reduced-motion: reduce` disables CSS animations (`autopilot.css`, `settings.css`) and respects motion settings.
- **Keyboard-only focus order:** Verified Tab order and visible `:focus-visible` rings across Homepage, Privacy, Briefing, Account, Flight HUD, and Flights picker (only `#space` canvas intentionally omits an outline).
- **Not covered:** Live production Clerk sign-in UI (tested with local Clerk fixture), native macOS/iOS Safari & WebGPU hardware rendering, and multi-hour campaign states (e.g., filled journal/mission lists with dozens of surveyed worlds).
