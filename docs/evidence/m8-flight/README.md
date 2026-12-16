# Flight lab and compact game evidence

All images are unscaled Chromium production captures at
`94e1307e465564fc2211fd08e40c88bce24e34d3` with software WebGL2.
The short flight and portrait frames show the main game. The other
frames use the isolated device check. None is a native hardware score.

- [Scan](short-scan.png) and [powered cockpit](short-powered.png)
  show the live compact HUD at 480 × 320. The short feedback takes
  priority over the invitation text. Both lesson choices remain.
- [Ignition review](short-consent.png) shows the fresh flight warning
  before committing to the practice burn. [Portrait](portrait-powered.png)
  shows the sound decision on top of the powered cockpit at 390 × 844.
- [Chase](manual-chase.png) and [cockpit](manual-cockpit.png) show
  the temporary manual exercise on the phone layout. Both were taken
  during the passing run with the same clock and validation as the
  earlier interrupted attempt.
- [Setup](setup.png), [checklist](checklist.png) and [packet](packet.png)
  show a separate load, deliberate interruption and local re-import.
  The two attempts in that packet cannot count toward any hardware slot.

Use [the owner procedure](../../../tasks/w10/MEASUREMENTS.md) for
new device checks. The build printed on each export must match the
build being tested.

## Observatory follow-up

These three original images come from `5a38dce140bf27fc3254528cf1abefa410120c88`
on bx_c6syq6tv. They use the production renderer with software graphics.

- [Jupiter](desktop-jupiter.png) shows the edge-on geometry check.
  [Track storm](phone-storm.png) centres the Great Red Spot.
- [Black hole](phone-hole.png) shows the enhanced colour disclosure
  on a 390 × 844 phone layout.

Both routes passed at both sizes. For motion, run
`node tests/m7-stars/motion.mjs` on Boat with a new `OUT` directory
after building. Set `PHONE=1` for the compact version.

## Release follow-up

These unscaled production captures use software graphics. Each group
has a separate capture revision. Each pair of cockpit pictures
shows two lighting conditions within a single flight.

- On the ringed world, compare [the first dusk view](dusk-before.png)
  at `2757a719` with [the corrected view](dusk-after.png) at
  `5e4f35d8`. The surface slope now varies across adjacent pixels.
- At `26f7b14f` read the navigation controls and velocity budget in
  [sunlight](cockpit-day.png) and [eclipse](cockpit-night.png).
  Compare the same lighting changes on a [short screen](short-day.png)
  and [in shadow](short-night.png). The additional [480 × 320 capture](short-safe.png)
  uses the colour-safe palette.
- In [the desktop planner](planner.png) at `498c58e1`, editing the first
  burn leaves the paused flight and forecast visible together. The
  [short Moon draft](planner-short.png) retains the exact suggested
  time. The note below Add burn was shortened after these pictures.

## On the ground

The [landing](landed.png), [setting Sun](sunset.png), [ridge crossing](sunset-crossing.png)
and [departure](departure.png) all come from `824fc10e` at 1280 × 720.
This was a real Earth Return in Chromium with software WebGL2. The Slow
tier uses a smaller rendering buffer. The ground is soft, and the ship
casts a dark, hard shadow. The terrain and solar radius are unchanged.
The flight held support for 120 ticks, showed six lighting times and
returned to exactly the same ship state before departure. The new
images show the patchy meadow and the partial solar disc at the horizon.
The details and the interrupted first run are in the
[W4 handoff](../../../tasks/w4/m8-finish/HANDOFF.md).

## Production tour on December 16

These unscaled images come from the desktop and touch journeys on
`f6f7ebf84336da31104d1f6eace2ebc7b92e814c`, served over the public
HTTPS preview. The software WebGPU tour supplied the [dust map](hosted-dust.png)
and [ring shadow](hosted-rings.png). The WebGL2 phone tour supplied
the [tidally locked ocean](hosted-ocean.png) and
[wandering planet](hosted-rogue.png). The phone planet is shown with
relief illumination. Switch to **Visible light** in the Observatory
to see what can be distinguished without that enhancement.

The full captures and saved flight comparisons are preserved on
bx_myeykjbm in the `m8-host2-f6f7ebf8-logs` directory. Each journey
visited all eight targets, returned to the original ship and produced
no page error. Later release checks are listed against their own builds.
