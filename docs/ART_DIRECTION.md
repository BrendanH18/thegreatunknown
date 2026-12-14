# Art and UX direction for M4–M8

The opening view should tell the player where they are before they read a
number. Frame a lit, working spacecraft against Earth's curved terminator
in live orbit. Leave room for the dark sky. A player should be able to
recognise the ship, find the horizon and make a first input without
dismissing an instruction screen.

This is the owner's direction for the remaining milestones. It describes
the intended experience and how to judge it. Current builds still need
individual evidence. Keep the agreed stack, simulation, accessibility,
performance budgets and full game scope.

## What to look at

Use ISS and Apollo photography to judge exposure, colour and scale. Use
SpaceEngine for the relationship between light, distance and apparent
size. Study NASA Artemis and The Expanse for functional spacecraft
construction, KSP for orbital map legibility, and Elite Dangerous and
Outer Wilds for restraint in cockpit cues and discovery. These are
references for original work. Preserve provenance for every asset.

Space feels vast when the dark portions of the frame stay quiet. Avoid
flat placeholder solids, generic cyan illumination, saturated bloom and
walls of diagnostic boxes. Give each bright surface a light source and
each instrument a job.

## Earth, light and scale · W2 and W5

**Earth comes first.** From orbit the lit sea should read differently
from land. A tight Fresnel reflection moves with the Sun and the eye.
Read cloud height from subtle parallax and shadows. Resolve the thin
Rayleigh and Mie limb and the warmer, longer path through air at sunrise
and sunset. Preserve the crisp boundary of direct sunlight. The horizon
must remain continuous through descent, tile replacement and cloud or
fog transitions.

Retain deep space blacks, a readable night side and plausible reflected
light, including Earthshine on the ship. Use a restrained ACES or AgX
response. When a bright limb fills the frame, faint stars should recede.
As the pilot pans into darkness, let exposure recover smoothly. A visible
change in exposure must not cause a change in star identity or shade the
HUD. Check the same pan in both directions.

**M7 showcase.** Compose the black hole against the actual surrounding
star field. Follow a star through the lens as the camera moves. The
warped field, silhouette and Doppler-brightened side of the accretion
disk should be distinguishable in one shot. Preserve the hot disk's
colour and internal structure through tone mapping. Flat white clipping
loses the very detail the shot is meant to reveal.

## Ship, cockpit and control · W2 and W6

Make the hard-surface silhouette readable at play distance. Matte thermal
blankets or tiles, brushed alloy and solar arrays need different roughness
and reflections. Place panel lines, slight wear and navigation strobes
where the hardware justifies them. Show pressure in the exhaust. In air,
look for a narrow bright core with shock diamonds. In vacuum, look for a
wide translucent expansion bell. Inspect both at the same throttle.

Instruments must read in full daylight and against space. Subtle camera
inertia and short vibrations can distinguish ignition, staging, RCS
puffs and entry. Honour reduced motion. Keep these effects separate from
the actual attitude, guidance and instrument readings.

The ship must respond promptly to attitude input. Show the difference
between selecting an assist, engaging it and reaching the target. Verify
prograde, retrograde, target hold and kill rotation by sight and sound.
Make throttle, countdown, pilot override and thermal load unmistakable
with sound off as well.

## First minute, instruments and maps · W8

Let the pilot fly during onboarding. Offer a short next action in context,
leave the ship visible, and clear or change advice when the flight changes.
Check the first minute with a pointer, keyboard and touch in portrait and
landscape.

- Anchor the translucent flight HUD at the edges. Keep **at least 85%**
  of the viewport unobstructed in normal flight. Measure the union of
  visible occupied regions, including panel backgrounds and touch controls.
  Count overlapping areas once. Exclude empty layout containers. Report
  the viewport, flight state and any exceptions separately. Inspect the
  actual subject too. A small panel can still hide the ship.
- Use crisp geometric sans-serif labels and aligned, fixed-width figures
  for changing telemetry. Set `font-variant-numeric: tabular-nums` and
  check the actual font as the values change. Reserve room for signs,
  digits and units.
- Use off-white readouts, muted amber cautions and clear red critical
  heat, collision and fuel warnings. Keep labels and shapes legible
  without colour, especially against the sunlit planet.
- Draw fine antialiased orbital conics. Distinguish prograde, current
  orbit, planned burn and sphere-of-influence transfer with colour-blind
  safe colours and redundant line or marker shapes. Mark apoapsis,
  periapsis and closest approach unambiguously. Pan and zoom smoothly.
  In both orbital and galaxy maps, prioritise the selection and move or
  suppress competing labels before they overlap. Keep the selected
  address and destination readable during motion and loading.

## Sound and silence · W9

Let an ambient score rise gently with discovery and approach, then recede
during deep cruise. Convey a burn through low hull vibration. Use brief
RCS ticks, growing atmospheric rush and structural creaks during entry.
A click can confirm a choice and a quiet chime can mark its result. Avoid
harsh beeps and repetitive alerts. Keep warning cues distinct over the
score and engine. Check silence, mute, tab suspension and return as
carefully as the loudest passage.

## Visual review and owner previews

For M4–M8, give the independent Opus 5.5 reviewer representative, native
resolution captures with the build, backend, viewport, quality setting
and route to reproduce them. Include the actual play view. A clean
photograph can supplement it. For transitions, include ordered frames
before, during and after the change. Watch the transition at play speed
where available. Identify emulated devices, software rendering and
unverified hardware.

Treat each of these as an actionable quality finding. Record the affected
shot, what the player loses, the responsible area and a reproducible
recheck. Apply the project's normal severity and review rules.

- Raised or washed-out blacks, clipped highlights or harsh banding in
  the atmosphere or bloom.
- Colliding or clipped HUD labels, shifting numerical columns or text
  that disappears over a bright planet.
- Visible seams, untreated flat surfaces, sudden detail changes, cloud
  jumps or atmosphere popping into view.
- A poorly balanced opening or showcase composition, including a subject
  hidden by its own controls.

Flag the hosted **M4 planets and landing** and **M7 showcase** HTTPS
preview links explicitly for owner inspection. Put each link with the
exact build and a short route to the shot in `PROGRESS.md`. State what
the preview actually enables and any remaining visual limitations.
