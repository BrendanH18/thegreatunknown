# Surface expedition controls

Built on `a874b862` using Boat `bx_am7hzmv9`. The public
`createLandingPanel(root, send)` API is unchanged.

## Flight integration

- Present `deck.update(display, visible)` every frame. A live
  `display.excursion` switches the panel to the **Surface expedition**
  region, even when `canFly` is false. Supply `display.samples` on the
  ordinary deck too. An empty array enables the empty log.
- Keep the landing panel active and the chase camera on the walker.
  Block ship controls while outside. Clear simulation input on pause,
  release and overlays even when the host rejects UI commands.
  The deck releases held controls, disarms the pad and closes the log
  when hidden. It sends changed axes, including the return to rest.
- The deck owns both stylesheets through Vite `?inline`. A fresh module URL
  also restores the styling. Dispose the deck to remove its style and
  listeners. The landing panel stats include walking, contacts and pad state.

## Pilot journey

On stable support select **Step outside**. **Choose site** has one option
per field site, indexed from zero, and **Ship** at `-1`. The arrow points
relative to the walker. The digits show distance, bearing clockwise from
north and the turn required. **Face target** turns in place. Walk within
2.5 m for **Collect sample**. **Guide to ship** selects the spacecraft
directly. Its range and bearing stay visible throughout the walk.
**Board** becomes available within 8.5 m when the simulation permits it.

Use W/S to walk, A/D to turn and Q/E to strafe. Hold Shift or toggle
**Brisk pace**. Hold the corresponding arrow buttons with a pointer,
touch or Space/Enter. A standalone assistive click makes a short step.
On a standard gamepad, centre the sticks and release buttons to arm.
Move with the left stick, turn with the right and hold the right trigger
for brisk pace. Shoulders cycle targets. D-pad up faces the selection
and down collects or boards when eligible.

**Field log** shows newest samples first in pages of 12. It records kind,
body, coordinates, ground altitude and collection time in seconds from
J2000 TDB. Matching local sites also show their finding. The ordinary
deck keeps **Field log** under its controls after boarding and in orbit.
Open **Flights** then **Landing controls** if the deck is closed. The
log blocks steering while open. The flight clock continues.

## Verification

- Passed `pnpm run build`, including all three TypeScript checks, focused
  ESLint and Prettier checks. The build reported its existing large
  boot, render and Rapier chunks.
- `pnpm exec playwright test -c tests/landing-deck/playwright.config.ts`
  passed 34 cases, 17 each in Chromium and WebKit. The suite uses the
  real deck, controlled displays, a remapped flight input listener and
  a simulated standard gamepad. Chromium also checks simultaneous
  touch contacts and cancellation.
- Verified 44 CSS pixel targets and point hits at 1280×800, 390×844,
  844×390, 320×568 and 568×320. Also tested a 34 px bottom reservation
  at 390×844. Compact flight normally hides Account behind the warp
  layout. Walking restores Account and places the speaker below the header.
  Both browsers now pass the Escape-to-pause check after closing the log.
- A separate Boat probe interrupted the first request for the production
  landing chunk, then imported it with a new query. In both browsers the
  390 px viewport displayed the fixed deck and 378 px movement pad after
  paint. No separate deck stylesheet was fetched. The one owned style
  disappeared on disposal.

In this checkout, `artifacts/expansion/field/controls/verified/` contains
`controls-checks.log`, `deck-retry.log` and 18 PNGs under `controls-shots/`.
Set `TGU_DECK_CAPTURES` to an output directory when running the suite to
recreate the screenshots. They show fixture readings on a blank canvas,
the actual flight header and a simulated sound strip at device scale 1.
The lead verifies the rendered walker, scenery, camera, save restoration
and ship locks in the integrated game. Native hardware and physical
gamepads remain unverified by this fixture.
