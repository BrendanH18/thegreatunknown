# The Orbit planner after the palette correction

These unscaled frames are from the production build of
`f4e51e6707ff4cd54efaa1cf8fccbed67b16926b`.

- [Standard](standard.png) shows the filled draft with the enabled
  Add burn button, slider handles and time controls.
- [Colour-safe](colour-safe.png) shows the alternative palette on a
  compact screen.

The older planner frames in [the flight record](../m6-flight/) document
the route before these controls were corrected. Use the two views here
for contrast and legibility. Chromium, Chrome and WebKit check the
enabled button's foreground and background colours, count four sliders
and check the painted pixels on the prograde grip. Independent checks
measured contrast in both palettes, confirmed a 10 m/s burn changed
the orbit and verified that a separately aborted burn remained editable.

The screenshots use software rendering on Linux. They establish layout
and visibility in the exercised configurations. They cannot establish
native Apple frame rates.
