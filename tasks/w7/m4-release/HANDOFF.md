# M4 Earth Return entry

Tested production source `b0cc9f287be99666ed2cba9d7b21563f92f303cf` on
`e483ca9bd1099a7fba070cab6ffa90295a4adc90`. Integrate through the source pin.

Choose **Flights → Earth Return** or pause a qualifying manual orbit.
**Prepare return** checks the actual paid history. **Cancel** closes the
panel, leaves the same orbit paused and focuses the canvas. Reopen via
Flights. Only **Transfer** relinquishes the orbit. A loaded flight lacks the
input history. **Fresh orbit → Start fresh** discards unsaved progress after
confirmation, boots a new insertion and pauses after a real tick. Neither
restart nor the one-shot `#flights` menu route writes a campaign slot.
The receiver keeps incoming styles and passes through the supplied map reader.

## Focused checks

Clean detached source on `bx_9z8rkn32`, loopback only. Run from the project
root at the source pin with a fresh output directory.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec vite build
OUT=artifacts/w7/m4-release/replay node tests/m4-return/entry.mjs
paths=$(git diff --name-only e483ca9b HEAD)
sfw pnpm exec prettier --check $paths
sfw pnpm exec eslint --no-warn-ignored --max-warnings 0 $paths
sfw pnpm exec tsc --noEmit
```

Both Chromium WebGL2 flows passed. Desktop 1280×720 used real thrust, coast
and Escape. Cancel during a held terrain request, HTTP 404 and retry led to
the ready display with the same 17,989 kg. At 390×844 touch, the menu,
Back, prograde refusal and fresh insertion led to a paused 18,000 kg offer.
The first powered-tick refusal and first blocked rapid confirmation are in
`6340c527` and `078097e7`. The final source explains coasting and separates
the confirmation from the original tap.

Install, build, formatting and browser types passed. Scoped ESLint reported
only the foundation's inline Program import. ESLint on stdin passed with the
lead's explicit type import from `b618d58f`. The earlier full typecheck reached
inherited node errors in flight-profile.manual.ts and orbit-review/fixture.ts.
The lead owns integrated gates, the contact preload assertion and W8's
post-entry controls. No native device, landing or offline claim here.

Logs, DOM readings and frames remain in
`~/tgu/artifacts/w7/m4-release/b0cc9f28/` on Boat. Five original frames in
`artifacts/w7/m4-release/frames-b0cc9f28/` on pi5 were inspected. Controls and
readings were legible, with the paused panel covering part of the ship on
portrait screens. Back restores the unobstructed view.
