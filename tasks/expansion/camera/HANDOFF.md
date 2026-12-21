# Flight camera and Settings

The camera task on Boat `bx_6fqhyfba` covers the play HUD, flight input,
Settings and their tests. It uses the current flight camera reset for
dragging and target framing. Photograph and Observatory still own their
own controls. The fixed station view hides the flight camera tools.

## Evidence

* Chromium and WebKit moved Saturn out of view on desktop and phone,
  then restored it by button and remapped shortcut. Both checked the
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

Touch checks use browser emulation. No native Apple run was performed.
