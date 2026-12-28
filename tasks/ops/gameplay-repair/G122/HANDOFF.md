# G122 · Portrait cockpit with Controls open

At 320 × 480 the [open tray](evidence/sound.png) covers portions of
the cockpit numbers on either side of the artificial horizon. Compare
the [closed tray](evidence/closed.png). I kept the two banks of keys
in place. The projected display spans roughly x 38–282 and y 147–197.
Neither side fits even one 44 px key outside it. Between the display
and the thermal controls there are 119 px for 182 px of keys. Relocating
the top pairs would split the controls or occupy the sight, sound
choices or guidance. The horizon, reticle, burn readings, Abort and
lower flight instruments remain visible. Closing Controls restores
the entire display. The [390 × 844 cockpit](evidence/phone.png) has
room for both the keys and the numbers.

## Changes

* At 320 × 480, tapping the speaker moved it behind Abort. Both
  browsers reported that Abort intercepted a tap on the expanded
  speaker. Compare [before](evidence/before-sound.png) and
  [after](evidence/sound.png). The speaker now stays beside its
  choices. A second tap at the original position closes sound and
  leaves the burn armed.
* At 360 × 640 the [tray summary](evidence/before-detail.png) covered
  the horizon, target, heat and lower figures. It also covered the
  lower figures at 375 × 667. On phones up to 470 px wide and 568–740 px
  tall the summary now fits [between the lower keys](evidence/detail.png)
  in the cockpit. The 320 × 568 view still has side keys over the numbers.
  The chase view keeps the central gap for the hull.
* [Pitch up](evidence/takeover.png) aborted guidance, left all 16 keys
  in their original rectangles and switched the readout to Manual.
  Stop rotation then selected Damp.

## Reproduction and checks

On Boat `bx_6g6ssbjw` I used the production bundle at `d21639b9`,
then rebuilt with the changes to [hud.css](../../../../src/ui/hud.css).
Start a fresh guest at `/play?mode=unknown&galaxy=42`, switch to
cockpit, open Maps → Orbit, set Prograde to 20 m/s and leave the
default delay. Tap Add burn → Execute next burn → Controls. Open and
close sound, then tap Pitch ↑. The [new test](../../../../tests/e2e/control-tray.spec.ts)
checks the same-position sound tap and key positions across takeover.
All ten control-tray cases passed across Chromium and Linux WebKit.

A temporary Playwright test followed the same actions with the
[lesson clock](../../../../tests/lunar/clock.ts) and the compact
[layout check](../../../../tools/compact-flight/layout.ts). Both
browsers passed at 320 × 480, 320 × 568, 360 × 640, 375 × 667 and
390 × 844. The minimum measured target was 44 px. The default graphics
captures use emulated touch, software WebGL2, Low at full scale,
DPR 1, standard colours, 14 px text and the initial sound choice.
The Chromium images show tick 136 closed, 192 with sound expanded,
168 at 360 × 640, 184 at 390 × 844 and 200 after takeover. The earlier
speaker image is tick 152. The earlier detail image is tick 168 during
a speaker trial whose rule was inactive at that size.

Both browsers also reached 100% thrust with Controls already open
at half render scale. The keys stayed in place through ignition.
The [WebKit firing view](evidence/webkit-firing.png) shows the sound
choices at 320 × 568 on tick 3576. At 320 × 480, 320 × 568 and 360 × 640
the second speaker tap closed sound without stopping the engine. Back
at 320 × 480, Pitch ↑ ended guidance and thrust fell to 0%.

The bundle, typecheck, scoped ESLint and Prettier checks passed. All
eight image files and both changed source files matched Boat Git object IDs.
Boat confirmed deletion of the sandbox at 14:14 UTC.
The open tray is outside the normal-flight overlay budget. Native
devices, cutouts and enlarged text remain unverified.
