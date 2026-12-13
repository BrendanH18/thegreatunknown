# W1 controls

Import createInput and the three settings functions from src/core/index.ts.
Give the flight canvas an accessible name, tabindex="0" and touch-action
none for drag. Return focus there after closing UI. Native dialogs and
visible aria-modal="true" containers own input. Mark inactive custom modals
hidden or aria-hidden="true". Consume overlay close keys before window
bubble. The root owns pause, touch merging, audio unlock and all feedback.

## Mapping

- defaultSettings().bindings lists all 32 A003 physical keys. Pass rebind
  a replacement layout. Missing entries start at defaults. Nondefault codes
  swap with the current owner in layout order. For successive edits send the
  full permutation with both sides swapped so the HUD and storage agree.
- Primary drag sends incremental look at 0.004 radians per CSS pixel,
  positive left and up. Space is momentary. X cuts held thrust and sends
  throttle zero. Pause and panel commands clear all momentary input.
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

On bx_f7tsfgb7, 81 unit tests passed. Run `node src/core/controls.probe.mjs`
in Boat for Chromium, Chrome and Linux WebKit. All three passed keyboard,
focus, drag, simulated pad and lifecycle checks, and actual quota exhaustion.
See ignored artifacts/w1/controls/ for logs, idle read timings and fixture
captures. Physical pads, OS lifecycle, native Safari and integrated HUD
behavior remain unverified. Idle reads do not measure flight performance.
