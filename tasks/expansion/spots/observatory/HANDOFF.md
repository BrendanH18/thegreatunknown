# SP-2 · Observatory links

Base `7bd0cfbafb`. The implementation at `5bb60612` adds the optional
target to `flightObservatory().open(key)`. Ordinary entry through
**Flights → Observatory** still opens Black hole. The first instrument
selection determines the heading, keyboard focus and visible part of
the target strip. The existing renderer, route checks, pause and return
to the ship still belong to the same Observatory visit.

**Copy link** reads the selected key at activation. The URL contains the
current origin, `/play` and one `observatory` parameter. It excludes the
source page's query, fragment, flight, save and camera state. The button
keeps its name. A successful write announces **Link copied** for two
seconds. If the browser cannot write to the clipboard, it opens a dialog
with the full read-only URL selected. **Done** or Escape restores focus
to the copy button.

The [shared helper](../../../../src/ui/copySpot.ts) attaches to a button
in a native dialog. Call `clear()` on a change of source or dialog close
and `dispose()` on teardown. Both cancel pending feedback. A clipboard
write already handed to the browser cannot be withdrawn.

## Checks on Boat

Use the production build and the
[two copy journeys](../../../../tests/e2e/observatory-link.spec.ts).
The first copies the default view and Jupiter and then releases delayed
clipboard failures after changing targets and closing the deck. The
second uses a phone viewport and touch input to test denied and absent
clipboard access, selection, wrapping and focus.

The first Chromium and Chrome checks started the confirmation timer
during the initial black hole draw. The page stopped answering polls
while rendering, and both tests timed out waiting for the confirmation
to disappear. The revised checks wait for a ready instrument with reduced
motion. The two-second timer and five-second assertion are unchanged.
The first traces remain in `artifacts/spots/observatory/initial-run`.

All six copy cases passed at `5bb60612` in Chromium, Chrome and WebKit.
The desktop, phone and short landscape deck journeys passed on the first
build, including PNG capture and all eight targets in landscape. The
optical recovery check reopened Sun with the flight still paused.
The paused Earth round trip also passed in all three browsers.

The first phone images showed the URL scrolling off the left edge and
poor contrast in the browser's text selection. The follow-up at
`77278c72` wraps the link inside a read-only text area and supplies
selection colours. See `artifacts/spots/observatory/before-wrapping`
for the first nine images.

At `77278c72` the production build, all three type checks, focused lint
and formatting, 30 owner and PNG tests and all six copy cases passed.
In Chromium 160 on Boat the native clipboard returned the exact link.
A delayed write completed after the player hid the controls and left no
stale confirmation.
The permission-denied and missing-API cases use controlled browser
substitutes. Each header action remained at least 44 × 44 CSS pixels.

At 390 × 844 the pilot used the manual fallback for each of the eight
ready instruments. Ctrl+C copied each complete URL without adding a
line break. The browser clipboard readback matched all eight, including
`ocean` for Eyeball world and `ring` for Ringed world. The receipt is
`artifacts/spots/observatory/checks/clipboard.json`.

### Original captures

On the Pi, `artifacts/spots/observatory/captures` holds the unscaled
PNGs from `77278c72`. Start at **Flights → Observatory** and choose
the instrument in the table. Captures used software WebGL2, reduced
motion and device pixel ratio 1. The receipts include the actual
copied URL, selected text, button sizes and backend.

| View and preset | Selection | Success | Manual copy |
| --- | --- | --- | --- |
| Jupiter · 1280 × 800 · High | `desktop-target.png` | `desktop-copied.png` | `desktop-manual.png` |
| Sun · 390 × 844 · Low | `phone-target.png` | `phone-copied.png` | `phone-manual.png` |
| Jupiter · 320 × 640 · Low | `compact-target.png` | `compact-copied.png` | `compact-manual.png` |

## Integration

Boat `bx_fuvd84tz` ran with a finite lease. After copying the evidence
to the Pi, the builder requested an exact stop. Boat reported stopping,
then returned 404 for the fork and its snapshot. The all-state listing
for this task was empty.

The lead owns query validation, startup from a shared URL, the Flights
control and combined release checks. These tests exercise the existing
in-game entry. Boat uses Linux software graphics and emulated touch.
Native Apple devices and operating-system permission prompts remain
outside this check.
