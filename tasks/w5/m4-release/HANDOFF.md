# M4 Earth and sunset

Source 6c53f06b0bf25b441fea84f29075c832c61fd60e on 82554ad19375bf977a9ef3e90d730f6e84acf800.
17bc2ff3 preserves the original C4005 display response.

Use `openSunset({ host, scene, view, picture, onClose })` from
`tools/worlds/surface-sunset/index.mjs` after withdrawing the chase display and
pausing its scheduler. The label reports preview time relative to landing.
The dry, supported site supplies a fixed 36 m eye and the actual next descending
Sun. No craft or mission steps occur in the preview. Restage the chase picture
on close. Call the returned dispose on teardown.

The meadow modulates reflected light before haze. The preview alone softens
the display toe with actual HDR and depth, fading to stock at 3.4 km. No extra
irradiance, terrain, contact or clock changes. The shared wind advances one
cloud field and its shadows at 12 m/s equatorial speed. It models advection,
without storm development.

## Focused checks on Boat

Frozen `sfw pnpm install --frozen-lockfile` on the foundation. At the source pin
Prettier check and ESLint with zero warnings passed on changed sources.
`sfw pnpm exec tsc --noEmit`, `sfw pnpm exec tsc -p tsconfig.worker.json` and
a node config restricted to tests/m4-worlds passed. Earlier full node typecheck
failed in inherited flight-profile.manual and orbit-review fixtures. Lead owns
integration, whole-game gates and review.

`sfw pnpm exec vitest run src/planet tests/m4-worlds tools/worlds` passed 120
tests in 26 files including seam/LOD, mask, light and sunset checks. At
17bc2ff3 the actual Vite worker returned 4,049 values for each of six biomes.
At 80 km altitude an 8 km baseline moved the cloud field 53 px versus 49.45 px
at sea level. Earth uses the registered approach mask. No interplanetary
journey was tested.

## Capture notes

Boat bx_6j8bdc23, /var/tmp/W5M4/work. Scratch Chromium SwiftShader probes
`bash ../run.sh toe-phone gpu 390 844` and `bash ../run.sh toe-desktop gl 1280 720`
used the return renderer and a recorded supported tick 39401. Both restored
21075815.374332443 s. This exercises the optical session independently of
the integrated pilot. Logs and PNGs in ../proof, including pairs.log and
release.log. The W8 sheet handover, play, pause and Escape passed at 17bc2ff3.

Pi artifacts/w5/m4-worlds-45669974 holds earlier GL and WebGPU controls
(9a5bdcfa) and orbit (45669974). Compare coast and later for an hour's change
in weather and glint off Iberia. A thin blue limb is visible. A few stars
show in daylight. In the new preview the desktop lower band at centre went
from RGB 1/0/0 to 37/21/14 and warm portrait from 9/2/0 to 55/42/26. Two sky
bands were unchanged. See artifacts/w5/m4-shadow-6c53f06b/centre.png and
warm.png. The foreground now shows muted brown and olive texture. The site
remains flat with a dark distant strip and a slight step in the silhouette.
