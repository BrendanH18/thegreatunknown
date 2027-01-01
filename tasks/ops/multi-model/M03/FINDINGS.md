# M03 Findings · New pilot on a phone (touch only)

Reviewed commit `891ea1cc` in Boat sandbox `bx_rk2zussw` using Playwright 1.66
with touch emulation (`hasTouch: true, isMobile: true, deviceScaleFactor: 2`)
in **WebKit** and **Chromium** at `390×844`, `844×390`, and `360×640`.

---

## Confirmed findings

### 1. [Misleading / Rough] HUD objectives and guides name `Autopilot` and `Maps`, neither of which appears as visible text on a phone

- **Steps to reproduce**
  1. Open `/` on a fresh phone profile (`390×844`, `844×390`, or `360×640`),
     tap **Play now**, and start flight (skip or finish the tutorial).
  2. Scan Earth, collect orbital dust, then tap **Target** → **Moon**.
  3. Wait for the flight log toast to clear so the persistent objective shows.
- **Expected**
  The control named by the objective (`Autopilot`, or `Maps` in mission and
  campaign guides) is visibly labelled on screen or directly reachable by that
  name.
- **Actual**
  The objective displays **`Autopilot → Fly to… → Moon`**, while the phone HUD
  contains **no visible `Autopilot` or `Maps` label anywhere on screen**
  (`hasAutopilotVisible: false`, `hasMapsVisible: false`). `Autopilot` is
  nested inside the unlabelled ringed-planet icon in the top bar (next to
  **Flights**, which keeps its text label). Mission and campaign hints also
  direct pilots to `Maps → Orbit`, `Maps → Galaxy`, and `Autopilot → Fly to…`.
- **Frequency**
  2/2 engines (WebKit and Chromium), 3/3 viewports (`390×844`, `844×390`,
  `360×640`).
- **Source**
  - [`src/ui/hud.css:922-926`](../../../../src/ui/hud.css) hides all top-bar
    `nav span` labels at `@media (max-width: 1080px), (max-height: 510px)`.
  - [`src/game/guide.ts:696`](../../../../src/game/guide.ts),
    [`src/ui/lesson.ts:70`](../../../../src/ui/lesson.ts),
    [`src/game/campaignHint.ts:211-295`](../../../../src/game/campaignHint.ts).
- **Evidence**
  ![Autopilot objective on 360x640 with no Autopilot or Maps label](webkit-p4-autopilot-objective-360x640.png)

---

### 2. [Rough] Scrollable panels hide primary action buttons below the fold with no scroll indicator

Unlike `Flights`, `Select target`, and `Autopilot` (which display `More ↓` via
`src/ui/menus.ts:37` and `src/ui/autopilot.ts:60,108`), the remaining
scrollable panels show no cue that controls exist below the fold:

- **Orbit planner (`.editor`)**:
  - Entering `10` manually in `Prograde` leaves **Add burn** completely
    offscreen below `.editor` on all three viewports with no scroll cue:
    - `390×844`: `.editor` `bottom: 836` (`scrollHeight: 584`, `clientHeight: 361`); **Add burn** at `y: 896.2–940.2`.
    - `844×390`: `.editor` `bottom: 382` (`scrollHeight: 646`, `clientHeight: 288`); **Add burn** at `y: 543.2–587.2`.
    - `360×640`: `.editor` `bottom: 632` (`scrollHeight: 584`, `clientHeight: 192`); **Add burn** at `y: 793.2–837.2`. In addition, focusing `Prograde` at `360×640` leaves `Moon course / Window passed` half-clipped at the top of `.editor`.
  - During the tutorial (`stage=edit`) at `360×640` and `844×390`, **Add burn**
    is also offscreen (`y: 652.8` in 640 px; `y: 433.5` in 390 px) with no
    scroll cue until the pilot taps **Use 10 m/s** or **Show control**.
- **New & saved flights → Landing tab (`dialog.flight-menu`)**:
  - At `844×390`, both the **World** selector (`y: 386.2–430.2`) and the
    primary **Practice landing** button (`y: 550.8–594.8`) are completely
    below the `390 px` viewport (`scrollHeight: 604`, `clientHeight: 376`) with
    no scroll cue. At `360×640`, **Practice landing** is partially clipped off
    the bottom (`y: 600.8–644.8`, `scrollHeight: 654`, `clientHeight: 626`).
- **Missions (`article`)**:
  - At `844×390`, **Accept mission** for `Two bearings` is completely below the
    fold (`scrollHeight: 400`, `clientHeight: 278`) with no scroll cue.
- **Landing controls (`.ldTools`)**:
  - In lunar hover (`Rate Assist`), `.ldTools` overflows with no scroll cue on
    all three viewports: at `360×640` (`scrollHeight: 300`, `clientHeight: 76`),
    **Zero rates** and **Pace 1×** are cut in half at the bottom edge and the
    `Vertical / East / North` rate steppers, velocity slider, and **Field log**
    are completely hidden below; at `390×844` (`300 / 152`) and `844×390`
    (`298 / 146`), the velocity slider and **Field log** are hidden below.
- **Upgrades (`div.store`)**:
  - `Jump drive` and `Heat shield` are completely below the fold on all three
    viewports (`1021 / 653` at `390×844`, `541 / 274` at `844×390`,
    `1021 / 481` at `360×640`) with no scroll cue.
- **Frequency**
  2/2 engines (WebKit and Chromium).
- **Source**
  - [`src/ui/orbit.css:99-102`](../../../../src/ui/orbit.css)
  - [`src/ui/flightMenu.css:76-78`](../../../../src/ui/flightMenu.css)
  - [`src/ui/landing.css:50-56`](../../../../src/ui/landing.css)
  - [`src/ui/missionPanel.css`](../../../../src/ui/missionPanel.css),
    [`src/ui/journal.css`](../../../../src/ui/journal.css)
- **Evidence**
  ![Orbit tutorial edit at 360x640 with Add burn offscreen](chromium-06-orbit-edit-360x640.png)
  ![Orbit manual edit at 360x640 with clipped Moon course and Add burn offscreen](webkit-p3-03-orbit-manual-360x640.png)
  ![Flights Landing tab at 844x390 with Practice landing offscreen](webkit-p2-06-landing-tab-844x390.png)
  ![Missions panel at 844x390 with Accept mission offscreen](webkit-p3-panel-missions-844x390.png)

---

### 3. [Rough] `Disengage` button text overflows both borders of its button at `360×640`

- **Steps to reproduce**
  1. Start a flight at `360×640` portrait (or rotate to `360×640` while
     Autopilot is running).
  2. Open **Maps** → **Autopilot** → **Fly to…** → **Moon** and tap **Engage**.
  3. Inspect the **Disengage** button in the top-right of the guidance strip.
- **Expected**
  The label fits inside its button border (either widening the button or
  wrapping at the soft hyphen `Dis­engage`, as it does at `844×390`).
- **Actual**
  `button.abort` is `50.0 × 44.0 px` (`left: 302, right: 352`), while its text
  `"Dis­engage"` is `60.2 px` wide (`left: 296.9, right: 357.1`) with
  `white-space: nowrap`, overflowing **5.1 px outside both the left and right
  borders**.
- **Frequency**
  2/2 engines (WebKit and Chromium), identical bounds (`50.0 px` button vs
  `60.2 px` text) in both engines.
- **Source**
  - [`src/ui/guidance.css:88-96`](../../../../src/ui/guidance.css) sets
    `width: max-content; white-space: nowrap;` at `@media (width < 370px)`.
  - [`src/ui/flightSpace.css:840-848`](../../../../src/ui/flightSpace.css)
    overrides `width: 50px; padding: 0;` and only restores `width: auto` at
    `@media (min-width: 371px)`, leaving `white-space: nowrap` trapped inside a
    50 px box at `width <= 370px`.
- **Evidence**
  ![Disengage text overflowing 50px button border at 360x640](webkit-p2-04-autopilot-engaged-360x640.png)

---

### 4. [Rough] Quick touch taps on `Walk forward` and ship `Thrust` produce zero movement or thrust with no hold hint

- **Steps to reproduce**
  1. Land on the Moon (via **Flights** → **New & saved flights** → **Landing**
     → **Practice landing** → **Settle −0.5**) and tap **Step outside**.
  2. Tap **Walk forward** briefly (instead of holding it down), then compare
     with a 2.5 s hold.
  3. In orbit, tap **Controls**, then tap **Thrust** briefly (instead of
     holding it down), then compare with a 0.7 s hold.
- **Expected**
  Either a quick touch tap yields a short visible step/pulse (as assistive
  clicks with `e.detail === 0` already get via `onclick`), or the on-screen
  touch pad tells the pilot to hold to move/thrust.
- **Actual**
  - Quick touch tap on **Walk forward**: distance stays `0.0 m walked · 0.0 m/s`
    in both WebKit and Chromium (a 2.5 s hold walks `5.0 m` in WebKit and
    `2.4 m` in Chromium).
  - Quick touch tap on **Thrust**: fuel stays `18000 kg` -> `18000 kg` with no
    visible throttle response (a 0.7 s hold reaches `100%` throttle and burns
    39–50 kg).
  - Conversely, holding a tap-only control (**Scan** held for 700 ms) still
    triggers cleanly on release (`stage: scanning` in both engines).
- **Frequency**
  2/2 engines (WebKit and Chromium).
- **Source**
  - [`src/ui/expeditionInput.ts:89-111`](../../../../src/ui/expeditionInput.ts)
    (`if (e.detail || !available()) return` skips the 150 ms tap pulse for real
    touch taps).
  - [`src/ui/controls.ts:62-88`](../../../../src/ui/controls.ts)
    (`if (e.detail) return` skips the 100 ms pulse for real touch taps).

---

## Suspected

None. Every visual issue observed in screenshots was verified against DOM
bounding boxes in both WebKit and Chromium.

---

## Preferences

- **Homepage CTA below the fold in landscape (`844×390`)**: The hero heading
  and subtitle fill the full `390 px` height so **Play now** sits at
  `y: 427–482` and the third line of the subtitle is half-clipped at the bottom
  edge of the initial viewport. (The page scrolls normally.)
- **Briefing footer links clipped at bottom (`844×390` and `360×640`)**:
  `About the game` and `Privacy policy` sit straddling the bottom edge of the
  viewport (`y: 364.5–410.2` in 390 px; `y: 613.2–658.9` in 640 px), while the
  primary **Start tutorial** and **Fly on my own** buttons are fully above the
  fold.
- **Footer `GitHub` link width (`41.6 × 44 px`)**: Slightly below `44 px` wide
  on portrait phones (`390×844`, `360×640`).
- **Keyboard shortcut badges on touch walking pad**: `Q/W/E/A/S/D`, `Shift`,
  and `C` keycaps remain visible on the surface walking controls on touch-only
  phones (unlike the ship steering tray, which hides `kbd` badges below 760 px).

---

## Coverage

- **Tested in both WebKit and Chromium** at `390×844`, `844×390`, and
  `360×640` with touch emulation (`hasTouch: true, isMobile: true`):
  - Homepage → **Play now** → Guest briefing ("Your first orbit") → **Start tutorial**
  - Full first-orbit tutorial: **Scan** (including 700 ms hold test) → **Collect** → **Open Orbit** → **Use 10 m/s** / manual `Prograde` entry → **Add burn** → **Compare** → **Review burn** → **Execute next burn** → **Countdown** (with **Controls** tray and **Flights** drawer opened and rotated mid-step) → burn completion (`check` stage).
  - Target picker (`Select target` → **Moon**), **Maps** picker, **Autopilot** (`Fly to…` → **Moon**, quote, **Engage**, **Disengage**).
  - **Flights** menu (`Saved flights`, `Landing` tab), lunar practice landing (**Rate Assist** hover, **Controls** tray open alongside landing deck, **Settle −0.5**, **Pace**, touchdown).
  - Surface expedition (**Step outside**, quick tap vs 2.5 s hold on **Walk forward**, **Face target**, **Field log**, **Board**).
  - Additional panels rotated across all three viewports: **Missions**, **Flight journal**, **Upgrades**, **Space stations**, **Settings**, **Heading holds** popover.
  - Every visible interactive control checked for ≥ 44 px touch targets, viewport containment, overlap/coverage via `elementFromPoint`, text clipping, and scroll indicators.
- **Not tested**:
  - Full multi-day real-time Autopilot transfer coast all the way from Earth
    orbit to Moon capture (verified engagement, coasting HUD, and lunar
    approach/landing separately via Practice landing).
  - Account sign-in / cloud sync flows (local preview runs without Clerk; covered by M09).
  - Physical mobile Safari/Chrome glass touch and virtual keyboard resize behavior.
