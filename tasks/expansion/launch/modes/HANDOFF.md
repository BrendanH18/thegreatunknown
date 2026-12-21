# LP-MODES · Launch a fresh flight

Base `4b9b4c82`. Only an ordinary `/play` launch reads the mode. A single
`mode=unknown` or `mode=sandbox` starts the requested mode through the
existing new-flight exchange with seed 1. A missing, invalid or repeated
mode opens Sol. The game removes `intro` and `mode` after the choice and
keeps the other parameters and fragment. Restart flight can repeat the
opening mode after a failure. Reloading the cleaned address opens Sol.

With `intro=1`, a new guest sees **Launch The Great Unknown** or **Launch
Sandbox** and **Learn the controls in Sol Campaign**. The second action
opens the existing live Earth lesson. Independent launch uses the existing
guest tutorial dismissal. Guests with a remembered choice or detectable
archive and browsers with a selected account skip the briefing. The link
does not select an account, restore a slot or request a save.

## Boat checks

Used `bx_cvgvf8xc` with Node 24.22.1 and the prepared dependencies.

- The Vite production build, TypeScript checks, scoped ESLint and
  Prettier passed. Vite reported its existing large chunk warning.
- The first-orbit and station payload suites passed all 12 unit tests.
- All 48 Playwright cases in `mode-start.spec.ts`, `first-flight.spec.ts`
  and `flight.spec.ts` passed across Chromium, Chrome and WebKit.
- The browser tests open Flights → New & saved flights to verify the
  active mode and seed. A manually saved seed 42 Unknown flight retained
  its revision and timestamp while the fresh Unknown flight used seed 1.
  The isolated account fixture saw only reads and kept the same pilot.
- The initial retry test aborted one request. Chromium fetched the boot
  module again and reached flight. Holding the block until restart made
  the failure reproducible. Restart and the Sol lesson worked with
  local storage, session storage and IndexedDB blocked.
- A separate Chromium check kept the selected pilot in local storage
  while denying IndexedDB and session storage. The Unknown link reached
  seed 1 with one API GET. Reload returned to Sol under the same pilot.

## Captures and integration

The lead has the local PNG paths under `artifacts/launch/modes/`.
The two `/play?intro=1&mode=…` links were captured before and after on
Chromium at 1280 × 800 and 390 × 844 with touch emulation on the latter.
The after sets include the live WebGL2 flight at Low, scale 0.5, and the
active flight menu. Both actions also fit without horizontal overflow
at 320 × 568 and 844 × 390. These are software-rendered browser checks.

During integration the lead replaced the cropped atlas in the Unknown
briefing with the starting orbit from a live Unknown flight. The
homepage test follows all three cards and decodes the matching image.
Production accounts, hosting and physical devices are outside this check.
