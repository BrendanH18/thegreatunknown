# Flight camera and Settings

The camera task on Boat `bx_6fqhyfba` covers the play HUD, flight input,
Settings and their tests. It uses the current flight camera reset for
dragging and target framing. Photograph and Observatory still own their
own controls. The fixed station view hides the flight camera tools.

## Evidence

* The build, lint and format checks passed. Vitest passed all 2,561
  tests with PostgreSQL, Earth detail and both flight sweeps enabled.
* Chromium, Chrome and WebKit moved Saturn out of view on desktop and phone,
  then restored it by button and remapped shortcut. All three checked the
  Settings SVG against the dialog heading and kept the current view.
* A Chromium replay froze a lunar approach 25 m above the surface.
  After a drag the reset frame matched the original PNG on desktop
  and phone, including all the landing instruments.
* The first survey checks covered chase and cockpit, the sound choice,
  the compact controls and the colour-safe palette. All seven measured
  frames per viewport stayed within the 15% HUD limit at 480 × 320,
  568 × 320, 390 × 844 and 1280 × 800 after the layout changes.
* The input checks cover a held keyboard burn and a held touch control.
  The landing journey checks verify that a paused camera redraws once
  and recentering on foot leaves the walker in place.
* All 42 focused Chromium and WebKit cases, eight Chrome cases and 38
  landing deck cases passed. The two Chromium sound checks passed with
  the speaker clear of the flight instruments and Abort. In Chromium and
  WebKit a touch pilot could recenter during the countdown and still abort
  before ignition.
* Claude Opus 5.5 High approved the game changes in
  [CAM-R1](../../../reviews/LOG.md#2026-12-21--flight-camera-and-settings).

Touch checks use browser emulation. No native Apple run was performed.
