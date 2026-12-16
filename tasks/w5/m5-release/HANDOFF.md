# M5 · Star details

W5 source and tests at efd3579e7f5ffcd4707745f102e974acd5580373 on 19b432d1.
W8 opens `profile(atlas)` from the selected row and closes it on replacement.
The modal owns one abort signal per inspection. Closing cancels animation,
ignores late results and returns focus. It never requests travel or writes time.

The log ruler shows primary orbits in AU. Open a row for period and radial
range. Sol uses the one-Sun calibration from formation.ts. Elsewhere the
verified destination supplies the estimates. HYG planets are simulations.
The blackbody swatch uses the sky's three bands with peak-normalized sRGB.
The binary preview uses the companion's relative ellipse, both GMs and the
flight Kepler solver. The view is face-on along the orbit normal, rotated to
place periastron at right. Positions scale equally about the cross. Symbols
are enlarged. Climate estimates exclude the companion. Motion is opt-in.

## Verification

On bx_6j8bdc23, frozen install on the foundation, then clean detached W5
checks passed. Run in the repository root.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/ui/atlas/profile* tests/m5-profile
sfw pnpm exec eslint --max-warnings 0 src/ui/atlas/profile*.ts tests/m5-profile
pnpm run typecheck
sfw pnpm exec vitest run tests/m5-profile src/ui/atlas
```

12 tests passed at e61f82da. The only subsequent source change was CSS,
checked with Prettier. In a fresh checkout of 52746d9d406bd6bcc3d5f70305e4d00ebedf0355
with just the four W5 profile sources overlaid and compared to efd3579e,
the frozen install and `sfw pnpm exec vite build` passed with large chunk
warnings. The Boat driver in ~/captures/m5-atlas/play ran
`node inspect.mjs ../aligned` with the output path expanded to absolute.
Earlier formatting warnings and the first wrapped axis tick are retained
in ~/captures/m5-atlas. The final check rejects wrapped or overlapping ticks.

Open the ordinary flight, pause, press G and choose Star details. Open
Earth, then Escape. HYG 71456 has no system and 16496 has simulated orbits.
Browse stars → Binary stars selected gen/1/0,0,10/0 with separation 701.1 AU
and period about 14,240 yr. The driver checked keyboard, touch, cancellation
before resolution, play, scrub, reset and closing during playback. Focus
returned to Star details, then flight. Fuel and pause were unchanged.

Earlier evidence in artifacts/w5/m5-profile-e61f82da. Chromium software WebGL2,
reduced motion, default flight settings. Desktop 1280×800 in sol.png and
pair.png, emulated touch 390×844 in phone.png and orbits.png. The latter
shows the lower part of the scrollable profile. Inspection found a desktop
tick displaced by 18 px because of font-relative column widths. The final
run under ~/captures/m5-atlas/aligned on Boat measured zero offset at both
ends for both layouts. Play now fits above the first fold. Scroll for timing
and orbits while Back to atlas remains available. No native phone or Safari
measurement. Full integrated gates remain with the lead.
