# W1 controls

Import createInput and the three settings functions from src/core/index.ts.
Give the flight canvas an accessible name, tabindex="0" and touch-action
none for drag. Return focus there after closing UI. Native dialogs and
visible aria-modal="true" containers own input. Mark inactive custom modals
hidden or aria-hidden="true". Consume overlay close keys before window
bubble. The root owns pause, touch merging, audio unlock and all feedback.

## Mapping

- defaultSettings().bindings lists all 32 A003 physical keys. A complete
  permutation replaces the layout. A single edit swaps with the current
  owner, including when submitted as a change to a copy of the prior map.
  An empty map resets defaults. Input uses the active layout and writes
  use the last saved layout. Pass W8's full permutation to both, especially
  after a failed write when the active and saved layouts might differ.
- Primary drag sends incremental look at 0.004 radians per CSS pixel,
  positive left and up. Space is momentary. X cuts held thrust and sends
  throttle zero. Pause, panel commands, Meta and context menus clear all
  momentary input. Modal changes refresh on DOM mutation delivery and
  synchronously on key and pointer down. The root restores canvas focus.
- Poll read(out) once per update, including while waiting for pad commands.
  The first standard pad needs a neutral sample on connection or reset.
  Left stick controls yaw and pitch, right strafe and lift, shoulders roll,
  D-pad up/down surge, right trigger thrust. Stick dead zone is 15% per axis,
  trigger 5%. Bottom/right/left/top face buttons scan, cut, cycle view and
  toggle orbit. Start pauses. Expose stats().armed and failed writes through
  the HUD's accessible status text. Dispose input during automated replay.

## Settings and evidence

Use defaultSettings during diagnostics. Player settings use only
thegreatunknown.settings.v1 in localStorage. Reads over 4096 UTF-16 units
fall back to defaults. Scale clamps to 0.5–2, vertical FOV to 30–120 degrees
and volume to 0–1. A false write result leaves session handling to the root.

## C201 revision

In bx_f7tsfgb7 run `node src/core/controls.probe.mjs` for Chromium, Chrome
and Linux WebKit. The probe covers lost releases on Meta and right-click,
nondefault remaps and persistence, focus, drag, simulated pads and lifecycle,
and actual quota exhaustion. Unit tests also cover malformed writes.
See ignored artifacts/w1/controls-r2/ for the checked SHA, suite logs,
idle read timings and fixture captures. Original evidence remains under
artifacts/w1/controls/. Physical pads, OS lifecycle, native Safari and
integrated HUD behavior remain unverified. Idle reads do not measure flight
performance.
