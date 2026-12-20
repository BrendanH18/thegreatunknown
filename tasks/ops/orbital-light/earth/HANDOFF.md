# Orbital light · Earth

Tested the Earth changes alone against `5b9eecbe` on Boat `bx_xs9f9arg`.
The existing two meshes, six maps, stream, upload policy, ground view,
flight clock and physics are unchanged.

- Two curved cloud decks at 2.7 and 7.6 km use the four G008 strata.
  Wind carries them together. The upper deck shadows the lower one,
  and the ground shadow follows the Sun. These are optical depth
  approximations with procedural fine structure.
- Splitting the scattering column at 9 km keeps the upper air blue
  through sunrise. A narrow fitted aerosol lobe follows the Sun.
  Dense limb air attenuates background stars. Faint night airglow
  and a synthetic auroral oval use the path through the upper shell.
- Wrapped texture footprints select explicit mip levels and up to
  four taps along the long axis. Body-fixed detail fades at distance.
  Water uses an albedo mask and a rough reflection. The district
  patterns inside the Black Marble lights are illustrative.

## Verification

The production build, type checks, scoped ESLint and Prettier passed.
With `EARTH_DETAIL=public/earth-detail.bin`, Vitest passed all 135 tests
across `src/planet`, `tests/m7-earth`, `tests/m7-assets.test.ts` and
`tools/worlds/earth.test.ts`. Run `node tests/m7-earth/orbit.mjs` to
exercise both materials with the optical packet on Chromium WebGL2 and
WebGPU. Both passed the solar azimuth, fallback, fade, blue limb,
background attenuation, polar emission, wind and deck isolation checks.

The ignored `artifacts/orbital-light/earth/` directory holds the scripts
in `scripts-final`, logs in `checks` and production captures with telemetry
in `live-{base,final}-gl` and `live-{base,final}-mobile-gpu`. The fixed
clock advances in warp through the terminator, daylight and eclipse.
See `opening`, `horizon` and `midnight` in each final set.

## Paired opening measurements

Chromium WebGL2 on SwiftShader, milliseconds per rendered frame.
Two browsers held the same simulation epoch after map promotion. The
driver alternated their order and discarded five warm-up frames each.
Values are medians of summed GL timer queries for each frame.

| Preset | Pairs | Earth and air, original → updated | All draws and resolves |
| --- | ---: | ---: | ---: |
| High 960 × 600 | 21 | 183.25 → 128.50 | 252.49 → 194.02 |
| Low 390 × 844 | 19 | 78.00 → 51.84 | 126.19 → 99.95 |

The more detailed limb cost 12.85 → 24.93 ms on High while the globe
fell from 169.71 to 102.00 ms. The raw runs are in `ten-paired`
(original first) and `ten-mobile-paired` (updated first). This measures
software rendering with the original camera and vehicle. Native device
shader compilation, frame rate and GPU cost remain unverified here.

## In-atmosphere follow-up

Reproduced the Opus finding on `0eafeb81` in Boat `bx_yuccbhu9`.
The sky was black throughout a daylight view pitched 45° up at 10 km.
The limb now clips the scattering column at the eye. Outward rays use
the viewer as their nearest point and the appropriate one-way table
transmission. A rising ray leaves the narrow aerosol glow even close
to sea level. The fitted path also shortens toward the zenith.

The expanded `node tests/m7-earth/orbit.mjs` failed on RC1 and passed
on WebGL2 and WebGPU. In both the fitted and baked cases, 100% of
daytime pixels looking up were blue at 10 km. The checks cover dusk,
attenuation with height and the crossing at 120 km. The opening and
arctic controls were byte-identical to RC1 on both backends.
The updated build, scoped ESLint, Prettier and all 139 tests in the
same 28 Vitest files passed on the follow-up checkout.

Under `artifacts/orbital-light/earth/`, see `descent-final-{gl,gpu}`
for the paired 960 × 600 views of the production Earth materials and
textures, isolated from the ship and sky backdrop. In the filenames
`10km-{day,sunset,contact}-{level,up}-{0,1}.png`, 0 is RC1 and 1 is
the correction. Sunset has a solar elevation of −0.3°. Contact is at
−3.2° on the depressed horizon. The scripts and results are under
`descent-checks`. In `descent-profile5`, 15 pairs of isolated GL draws
put opening air at 42.86 → 40.39 ms and arctic air at 31.24 → 31.56 ms.
This second Boat has a different host speed from the first.

## Compact mip transfers

Boat `bx_6gs264mf` started at `15809807`. An explicit third argument
`'mip-tail'` to `MapDecoder.decode` asks for the compact day, lights and
cloud chains from level two through 1 × 1. Both endpoints reject 8K
sources for this request. The worker keeps the same successive filters
and sends only the requested levels. The renderer checks the returned
dimensions and uploads the complete reply. No cache was added.

The Vite probe in `artifacts/orbital-light/earth/map-transfer/` counted
the backing buffers on actual worker messages before decoder admission.
The original Chromium run delivered 67,108,867 bytes per set. Chromium,
Firefox and Linux WebKit each received 4,194,307 bytes for a preview or
distant Earth, saving 60 MiB per set. Ordinary fetch, measured fetch and
supplied bytes all matched every retained byte of the corresponding
full decode in each browser. Opening compact sets still transferred
67,108,867 bytes. The encoded inputs and filtering work are unchanged.
The probe measures neither decode time nor peak worker memory.

The production build, scoped ESLint and Prettier passed. Vitest passed
540 tests across 59 files in core, flight, render, Earth map validation
and the M7 Earth client. The worker test exercises the actual handler,
checks the transfer list and compares all retained R8 levels. Further
tests cover reply size, oversized backing stores, promotion, cancellation,
the deadline wrapper and transport variants.
