# M5 · Paid travel

Source `2bd0f2bb5f6e0956042a24c7ceaab28d93790c57` on `19b432d13feab8503de1e04779be5822cc4d9432`.
The atlas supplies an ID. Resolve it again, check the held departure before
pricing and at adoption, then book one fare and arrival in the candidate.
The notice names the destination, orbit assist and drive delay. A companion
has survey data through its authenticated primary but no travel address.
No change to the save format, fuel cost, clock or campaign unlocks.

## Reproduce

Use the integrated game `52746d9d406bd6bcc3d5f70305e4d00ebedf0355`
with W4 ephemerides, W6 pair generation and the W7 source above.
The standalone W7 foundation has single stars only.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/flight/journey{,Orbit,Panels,Record}.ts src/game/jump.ts tests/m5-travel
sfw pnpm exec eslint --max-warnings 0 src/flight/journey{,Orbit,Panels,Record}.ts src/game/jump.ts tests/m5-travel
sfw pnpm exec vitest run src/flight/journeyOrbit.test.ts src/flight/journeyService.test.ts src/game/survey.test.ts tests/m5-travel
pnpm run typecheck
sfw pnpm exec vitest run tests/m5-travel tests/m5-pairs/flight.test.ts
sfw pnpm exec vite build
OUT=artifacts/m5-travel-fresh node tests/m5-travel/pilot.mjs
```

The pilot uses Chromium WebGL2 with SwiftShader and ordinary controls.
Start Sandbox seed 0, open the atlas, look up `gen/1/11,0,1/1`, review,
confirm and press Escape while the replacement is hidden. The old canvas
and 18,000 kg remain. Retry for a single arrival at `/disk/p0` with
17,833.333333333332 kg. Pause before capturing, save, export, reload,
load Sandbox and inspect Ran (`hyg/16496`) before the drive recovers.

## Evidence

Test pin `8d6c6dd028e6cf63f8587d83d670c7308c564973` passed 41/41
focused tests, typecheck, formatting and lint. On the integrated build the final
Chromium pilot (1024×640 CSS pixels at 0.75 device scale) read the
arrival notice before pausing and opened the atlas at the committed
reload. The one arrival at 21074221.65 left 12.81696 seconds at save.
After reload Ran showed Drive cooling, Review jump was disabled, and
closing the atlas returned focus. No page errors. No native GPU or
other engine coverage in this check. The lead owns combined gates.

On Boat `bx_9z8rkn32`, see `~/tgu/artifacts/w7/m5-release/`. The
integrated build log is `52746d9d/build-8d6c6dd0.log` and the final
pilot and export are in `52746d9d/8d6c6dd0/`. W7 checks are in `8d6c6dd0/`.
The same seven travel tests plus four W6 pair tests passed in
`52746d9d/with-3f8c7d29/suite.log` against the combined source.
An earlier test tried to spy on the frozen authority. The final test
observes a wrapper and leaves the authority intact.

The small Pi packet in `artifacts/w7/m5-release/frames-52746d9d/`
contains the original 1280×720 and 390×844 views from `85d23bdd`.
Review, cancellation and settled paid flight are readable. The arrival
text was checked in the DOM and had expired in the settled images.
The packet's `1fe94d64` export has one arrival at 21074221.4 and
9.767075 seconds of drive recovery left. Ran was already eligible when
that pilot opened the atlas after reload. Earlier unpaused captures
saved at zero cooldown and two attempts checked the notice too late.
Cooldown uses real unpaused seconds. Slow software rendering can spend
the interval while the fixed-step clock advances only a few seconds.
