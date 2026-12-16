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

## R1 · Ordinary flight terrain

From 19f6b24f, production source 258fe2f80ce0c3650ba1e67db4e28509fcbc55fd,
tests 54c9df7971a62fef02d2947c40b15624d94a5315. W1 creates one
`createFlightTerrain(seed, random.fork('terrain'))` per session. Release
the previous view before attaching `pass(body)` and dispose the owner on exit.
Two lazy worker lanes share one queue across visits. W4 uses
`flightGround(seed)` and `flightReliefBound(body)` in metres. For the six
supported solids the absolute bound is `16000 * min(1, radius / 2000000)`.
Earth and unsupported bodies have no pass and zero procedural height.

The old 17,031,648-byte reservation prevented compact admission. Flight now
stops at 144 splits, up to 438 leaves per cover. Two covers reserve 12,817,632
geometry bytes. With W1's 2,956,340-byte scene, 4,148,972 bytes remain in
the 19,922,944-byte ticket. Detail adds 349,524 texture bytes. CPU tile
reservations include shared headers. Upload limits and the default 192-split
selector outside this view are unchanged. Extreme views may stay coarser.

On bx_6j8bdc23 in ~/tgu with frozen dependencies, `bash ~/captures/m4-terrain/check.sh cap`
passed changed-file Prettier and ESLint, browser, worker and Node TypeScript,
and `sfw pnpm exec vitest run tests/m4-worlds src/planet/ground src/render/surfacePass.test.ts`
(66 tests). See ~/captures/m4-terrain/cap.log for commands. Checks include
worker versus flight heights for all kinds, compact selection under pressure,
interrupted shared and transferable writers, mixed LOD edges and teardown.

Chromium SwiftShader captures use the game renderer, chase camera, ephemeris,
normal body profiles and worker tiles. In ~/captures/m4-terrain, draw.sh ran
`bounded gl unknown mars io europa mercury fixture` and `compact gpu unknown`
from ~/tgu. The bounded and compact directories include the scratch drivers.
All seven views reached current terrain with 13–19 drawn patches, zero
missed draws or failed tiles. Renderer bytes and resident tiles returned to
zero after each view. Both queues closed with zero outstanding bytes.

See artifacts/w5/m4-terrain-258fe2f8 on the Pi. GL at 816×460 supplied
`unknown.png` (seed 1, Unknown insertion at 400 km above ocean world
`gen/1/10,-1,1/0/start/p0`), `mars.png` (desert), `io.png` (volcanic),
`europa.png` (ice), `mercury.png` (rocky) and `lava-fixture.png` (Mercury
with kind explicitly changed to lava). The latter five use sunlit circular
starts. WebGPU at 390×844 supplied `unknown-phone.png` at the same Unknown
insertion. See gl.log and gpu.log. This verifies materials and rendering.
The later lava generator, HUD, integrated ticket and player navigation
belong to the combined build. Near terrain retains the existing approximate
sky fill on ocean and desert. Earth's optical path is separate.

The ship reads clearly against the blue ocean in both views. Distant
shorelines look angular, especially at left on desktop. Mercury and Europa
show repeated fine texture. The lava fixture has bright red patches and a
short dark band near the lower right limb. Check this in motion on the
generated moon before attributing it to terrain coverage. No star catalogue
or HUD was supplied to these renderer captures.
