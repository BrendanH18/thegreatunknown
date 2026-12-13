# W1 controls

Import createInput and the three settings functions from src/core/index.ts.
Give the flight canvas an accessible name, tabindex="0" and touch-action
none for drag. Return focus there after closing UI. Native dialogs and
visible aria-modal="true" containers own input. Mark inactive custom modals
hidden or aria-hidden="true". Consume overlay close keys before window
bubble. The root owns pause, touch merging, audio unlock and all feedback.

## Mapping

- Every rebind, read and write resolves its map independently from the
  32 A003 defaults in defaultSettings().bindings. Complete permutations
  apply exactly as submitted. W8 and the root should send both sides of
  every swap in the complete map to preserve other custom bindings.
- Missing keys start at defaults. Ignore unknown names, invalid codes and
  explicit default entries. In default layout order, swap each requested
  nondefault code with its current owner. For duplicate requests the last
  nondefault request wins. For example, setting thrust to KeyG on a copy
  of the defaults always gives galaxy Space. An empty map resets defaults.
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

## C201 round three

In bx_f7tsfgb7 run `node src/core/controls.probe.mjs` for Chromium, Chrome
and Linux WebKit. The probe repeats each map with unchanged and changed
volume, checks saved layouts and presses the mapped keys after every call.
It also covers lost releases on Meta and right-click, focus, drag, simulated
pads and lifecycle, and actual quota exhaustion. Unit tests also cover
malformed writes, collision order and a permutation of all 32 codes.

See ignored artifacts/w1/controls-r3/ for the checked SHA, logs, idle read
timings and fixture captures. The r2-repro.log file records the expected
failure of the new regression test on f0c40db. Earlier evidence remains
under controls/ and controls-r2/. Physical pads, OS lifecycle, native Safari
and integrated HUD behavior remain unverified. Idle reads do not measure
flight performance.
