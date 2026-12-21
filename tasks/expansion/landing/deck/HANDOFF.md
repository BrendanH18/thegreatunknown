# Surface flight deck

Built against `d3001cdf`. Import `createLandingPanel` from
`src/ui/landing.ts` and pass the same root as `createHud`. The panel adds
one sibling named `.landingDeck` and imports its own styles. Call
`update(display, visible)` on presentation, include `stats()` in diagnostics
and call `dispose()` when retiring the flight. Pass false when a menu,
another view or a pause covers the controls. The panel also hides when
`display.active` is false. The host owns whether any command is accepted.

## Pilot controls

- Select Manual or Level to adjust throttle. The slider covers 0–100%.
  The step buttons and ↑↓ change it by 0.1 percentage point. Set hover
  throttle copies the indicated fraction once. It does not hold altitude.
- Rate sets surface velocity targets. Select an axis and use the slider or
  step by 0.1 m/s. With flight focus use ↑↓ for vertical, ←→ for east and
  Shift+↑↓ for north. Settle commands −0.5 m/s and zero horizontal motion.
  Zero rates cancels motion targets on all three axes.
- Auto reveals Approach and To orbit. Selecting either requests powered
  guidance. Pace cycles at the host. Rate locks pace near the surface.
  Physical contact exposes Pace in all modes while the gear settles.
  Launch appears only on stable support with `canFly` true.
- Mark accepts signed degrees, with negative south and west. A mark gives
  bearing and surface distance. It has no steering authority.
- The heading folds the controls while keeping readings and Cut available
  in flight. Short screens allow scrolling within the controls. Escape
  returns keyboard focus to flight from an editor or control. Flight
  bindings and the external toggle remain with the host.

## Boat verification

Boat `bx_6zdukwyp` passed `pnpm run typecheck`, focused ESLint and Prettier
checks. Run `pnpm exec playwright test -c tests/landing-deck/playwright.config.ts`
with no existing Vite server in the checkout. Chromium and WebKit passed
all 16 cases. Tests drive the real panel with controlled displays, check
the emitted commands, the sampling interval and hidden states, and check
44 px controls and hit testing after scrolling at 390×844, 844×390,
320×568 and 568×320. A development run that reused a running Vite server
lost its first WebKit tap to a queued full reload after editing the
module. Reproduced the reload and changed the suite to own its server.

The ignored `artifacts/expansion/landing/deck/` directory contains the
test log, PNGs and viewport records. The `game-*` captures mount a fixture
display on the stock `/play` chase view in Chromium with software WebGL2,
Low preset and DPR 1. The harness hides the old footer, mission, lesson
and sound strip to reserve the host layout. The `webkit-*` captures use
an isolated gradient backdrop. All readings and phase changes are fixture
values. These shots cannot verify physical contact or the final camera.

## Integration checks

The agreed reservation is the left 36% up to 344 px below an 88 px header
on wide screens, and the bottom 37% on phones in portrait. The stock
390×844 camera places the ship partly behind the expanded panel. Compare
`game-portrait.png` and `game-compact-panel.png`. The lead is coordinating
a camera adjustment. Recheck the expanded panel, controls tray, sound
strip and entry warnings against the integrated camera, especially on
phones. Verify manual overrides, paid descent, contact, launch and return
to orbit on the integrated build. Native devices remain untested here.
