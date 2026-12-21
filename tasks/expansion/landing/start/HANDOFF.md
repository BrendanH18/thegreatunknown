# Fresh Sandbox landings

From **Flights → New & saved flights → Landing**, choose **Practice landing**
for the recommended Moon site. The world list also offers Earth, Mars and
24 other solids in Sol. Phobos is excluded because its sphere of influence
ends below the ground. The flight stepper would immediately switch to Mars.
Choose **Coordinates** for signed planetocentric degrees, positive north
and east. Review the site, seed and unsaved progress before **Start flight**.
The ordinary starts keep their independent orbit choice.

## Integration

- Forward `new` with `mode: 'sandbox'` and `approach` only to a fresh
  Sandbox in Sol. Reject a simultaneous orbit choice. The lead owns that
  routing and the initial zero-speed Rate hold.
- Call `practiceApproach(system, request, map, signal)` with the new seed's
  flight surface and caller-owned map. The caller disposes the map, including
  on cancellation. Show the message for errors named `PracticeError`.
  Preserve the previous flight until preparation and adoption succeed.
- A null site scans the sunlit hemisphere at the ordinary arrival epoch,
  preferring safe slopes of 1° or less. Requested coordinates are checked
  once and never moved. The centre begins 33 m above the terrain, giving
  the 8 m pads 25 m of clearance. The ship spins and moves with the world.
  Local −Z points up. In the missions update, Earth starts increased
  from 9,000 kg to 16,000 kg for a return to space. Venus retains 9,000 kg
  for throttle margin. Other worlds get 18,000 kg. Delta-v uses the Sandbox engine.

## Evidence

Boat `bx_c5c5g7uv` ran the start changes over `d3001cdf`. Ignored captures
and logs are under `artifacts/expansion/landing/start/` in this checkout.

- `pnpm run build` passed including all TypeScript projects. Focused
  ESLint and Prettier passed. Vite reported its large chunk warning.
- `pnpm exec vitest run tests/practiceApproach.test.ts src/flight/sandboxOrbit.test.ts`
  passed 43 tests. All 27 starts advanced one numerical tick in their own
  frame. A map fixture used real flight heights and the distributed Earth
  coast mask, with separate hazard, slope, outage and stalled download cases.
- `PRACTICE_CAPTURE=1 pnpm exec playwright test tests/e2e/practice-landing.spec.ts tests/e2e/flight-menu.spec.ts tests/e2e/flight-menu-preserved.spec.ts`
  passed 51 cases across Chromium, Chrome and WebKit. The menu fixture
  captured keyboard navigation at 1280×720 and touch at 390×844. The six
  landing controls measured at least 44 CSS pixels in each dimension.
- `pnpm exec playwright test --project=chromium tests/e2e/sandbox-orbits.spec.ts`
  passed the Saturn start, save, phone reload and service in the production build.
- The `live-*.png` captures show Chromium on Boat running `/play` with software
  WebGL2, Low and 0.5 render scale. Open the route above with seed 1 for
  `live-moon-desktop.png` (1280×800) and `live-moon-phone.png` (390×844).
  Choose Earth and enter 25.6°, 12.8° for `live-earth-phone.png`. Rotate to
  844×390 and scroll to the primary action for `live-earth-landscape.png`.
  Both confirmation screens were cancelled and returned to Sol and the
  focused flight canvas. Chromium reported no uncaught page errors.

The lead still needs to verify the integrated map, rate control, contact,
save, reload and liftoff. The browser fixtures verify the confirmed action.
Emulated phones do not certify physical devices.
