# W8 · Cockpit contrast

Base `2757a7192dc9fb8e348e4d1ec111c96c0f136a6f` on feat/ops/m8-main.
Use `26f7b14f56b070ea5905cc19756b2be7c4dfe3af` on feat/w8/m8-finish,
including its parent. The assignment came from `f589a803`.

## What changed

The original M7 desktop cockpit and W7 phone captures showed the lit
frame through the lesson and navigation text. The reserve crossed the
bright edge of Earth. In flightSpace.css the Δv plate now follows the
reading beside Fuel in both views. In the cockpit the desktop view and
map buttons and the lesson each have their own translucent navy backing.
Short phones keep an open invitation with a continuous dark outline
painted behind the letterforms, including the small flight labels.
No camera, lighting, flight logic, typography sizes, control geometry,
keyboard bindings or message text changed. Compact layouts retain their
existing rules for icon-only buttons, the reserve and live feedback.

In a fresh flight press V or tap the eye, leave the invitation open
and hold Space. Check the diagonal struts under the invitation, the
upper crossbar under Cockpit and Maps, and Δv above the horizon. Release
Space and use ] five times to coast at 1000×. With the backtick overlay
confirm sunlight reaches 0, return to 1× with [ five times and close
the overlay. Let the temporary warp message clear.

## Reproduction

Only `bx_7necnryg`. Clean detached clone from the existing read-only
checkout, exact pushed revision in `~/m8-contrast`. Logs and original
images are under `~/w8-finish`. Use a new output directory to repeat.
Run the suites in sequence, each with its own loopback server.

```sh
out="$HOME/w8-finish-repeat"
mkdir "$out"
sfw pnpm install --frozen-lockfile
sfw pnpm exec eslint --max-warnings 0 tests/m8-contrast
sfw pnpm exec prettier --check src/ui/flightSpace.css tests/m8-contrast
sfw pnpm exec vitest run src/ui/readings.test.ts src/game/tutorial.test.ts src/game/survey.test.ts src/ui/bindings.test.ts tests/m6-readout --maxWorkers=1
sfw pnpm run build
sfw pnpm exec playwright test -c tests/m8-hud/playwright.config.ts --project short -g "the first survey" --output "$out/short2"
sfw pnpm exec playwright test -c tests/m8-contrast/playwright.config.ts --output "$out/light2"
sfw pnpm exec playwright test -c tests/m8-hud/playwright.config.ts --project landscape --project portrait --project desktop -g "the first survey" --output "$out/remaining2"
sfw pnpm exec playwright test -c tests/m8-hud/playwright.config.ts --project landscape --project portrait -g "the first survey" --timeout 720000 --output "$out/phones2"
sfw pnpm exec playwright test -c "$HOME/w8-finish/compact.config.ts" --project chromium --project webkit --workers=1 tests/e2e/compact-flight.spec.ts --output "$out/compact"
```

`checks.log` records the frozen install with pnpm 10.34.5 reusing 141
packages, scoped ESLint, formatting, 28 passing tests in five files,
all three strict TypeScript configurations and the production build.
Vite retained the large render chunk warning. The final command uses
the Boat-local wrapper in the log directory. It imports the root
Playwright configuration and points at the existing e2e directory.
It starts just the dev server on 127.0.0.1:5173 for the tools pages,
leaving the second preview server off. No tracked test or package
configuration was changed for these reruns.

## Mask and contrast checks

The new test uses the real flight and the existing lunar clock and
opening helper. Only rAF timestamps are controlled. Both captures
of a pair use the same accepted tick with no pause or debug overlay.
The mask clears the page background and hides only the scene. Every
nonzero alpha pixel in the unscaled image counts once, including the
sound owner. Each pair has a JSON receipt. The gate uses the integer
comparison before rounding. The test also checks the centres and
corners of the four 44 px or larger controls and a 4.5 contrast floor
for the text against its local backing composited over white or its
dark outline. Edge antialiasing varies by display.

First attempt `c3a260606f4fd7fef2aa3349c2a7e9b9596baf7e` in
`~/m8-finish` passed the 568×320 survey but exceeded the 23,040 pixel
limit at 480×320 with 23,270 powered and 23,503 in the accessible
palette. See `install.log`, `initial-build.log`, `initial.log` and
`initial/`. The replacement paints a 2 px stroke under the fill,
leaving a 1 px outer edge. The check and denominator are unchanged.

Both cases in `light2.log` passed in 9.2 minutes. Chromium used software
WebGL2 at DPR 1 with the standard palette, 14 px base font, sound choice
open and touch emulation on the smaller screen. The compact pilot tapped
the eye and used the keyboard for thrust and time warp. The desktop
pilot used V. Both ran with the full invitation visible, sunlight 1 at
100% thrust and sunlight 0 at 0% thrust. Counts below include the whole
HUD and the sound controls.

| View | Sunlit, tick 24 | Eclipse, tick 496 | 15% limit |
| --- | ---: | ---: | ---: |
| 568×320 Low | 25,287 | 25,140 | 27,264 |
| 1280×800 High | 93,383 | 93,097 | 153,600 |

The first unchanged survey at 480×320 passed all seven states in
1.4 minutes (`short2.log`). Desktop passed all seven in 7.2 minutes
(`remaining2.log`). The same run reached the 240 s overall test timeout
on both 568×320 and 390×844 during Start lesson reachability after
saving the sixth receipt. All six saved mask counts at each size met
the budget. Keep the failure screenshots and error contexts in
`remaining2/`. The phone rerun uses the desktop allowance of 720 s
overall with identical actions and assertions.

Both phone reruns passed together in 2.7 minutes (`phones2.log`).
The unchanged compact flight regression passed all eight Chromium
and WebKit cases in 1.1 minutes (`compact.log`). The following counts
are from the four completed survey runs. The first four states are
chase. The final three are cockpit. Safe and Replay use the accessible
palette and enabled sound. The remaining states use the standard
palette with the sound decision pending.

| Size | Offer | Scan | Discovery | Collected | Powered | Safe | Replay | Peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 480×320 | 21111 | 20740 | 20290 | 22278 | 22585 | 22302 | 20301 | 14.704% |
| 568×320 | 24809 | 24590 | 24080 | 26034 | 26350 | 25344 | 23361 | 14.497% |
| 390×844 | 29334 | 32854 | 31315 | 33657 | 47973 | 43661 | 30079 | 14.574% |
| 1280×800 | 66776 | 70863 | 69256 | 73124 | 99731 | 92411 | 74794 | 9.739% |

## Visual evidence

Six live shots and six matching masks are in `~/w8-finish/native`
with `~/w8-finish/native.sha256` alongside the directory. The four
sunlight and eclipse pairs came from `light2/`. The 480×320 powered
and accessible pairs came from `short2/`. The first two transfer slots
were released without copying because the Pi showed swap-out. After
a full minute with zero swap traffic, 3.32% mean I/O wait and final
load 0.60, the single authorised transfer of 12 original PNGs
(1,974,364 bytes) completed at 21:03:44 UTC on December 16. On the
coordination host see
`/home/pi/code/thegreatunknown/artifacts/w8/m8-finish/native`.

I inspected all six live originals at native resolution. The crossbar
remains visible through the separate Cockpit and Maps backings. The
lesson crosses the strut without losing the end of either line. The
small Δv reading is distinct from the sunlit horizon. The short phone
still shows the strut through the spaces between words. The reticle
and physical dashboard stay clear in both lighting conditions.

These are Linux software captures and emulated touch. Hardware timing,
native font rendering, physical input, Apple devices and independent
visual sign-off remain outside these checks.

## Shutdown

Both detached clones were clean. No project server, test or browser
process remained and both loopback ports were closed. All 12 staged
originals passed their Boat checksum check. `boat stop bx_7necnryg --exact`
completed without force at 21:14:33.673 UTC on December 16, 2026.
`boat info` confirmed stopped and verified the final snapshot at
21:14:33.634 UTC. `boat snapshot latest` confirmed completed generation
2960, `33135fcf-d667-4190-860b-f75dc7b4cb7b`. Only this handoff was
added after verifying the source revision.
