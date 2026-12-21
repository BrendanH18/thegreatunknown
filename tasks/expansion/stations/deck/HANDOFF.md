# Station deck

Built on `706bfe56`. Apply `e0240412` and `70ca5b85` in order.

## Integration

`createPortPanel(root, issue, focus)` mounts a non-modal **Station controls**
region, including its styles. Supply the flight canvas focus callback. Call
`update(display, visible)` every visible frame, even with a transfer quote or
at the berth. Present once with `visible = false` when hiding the overlay.
Only manual approach sends translation. Keep normal flight input suspended
while the panel owns controls. Send pilot feedback and refusals through
`display.message`. The host checks commands against live state and owns fuel,
time, service, fittings, persistence and the return to flight.

In landscape the camera can reserve the rightmost `min(340px, 40vw)`. In
portrait and square views reserve the bottom `40dvh`. The panel leaves the
top 70 px clear plus the safe area. Short screens scroll within the panel.
The sight stays visible on supported phone sizes. Abort and Depart remain
outside the scroll area. Tapping Manual brings the jets into view when the
host presents the mode synchronously.

Readings update at 10 Hz with immediate changes to actions, warnings and
pilot messages. `stats()` reports samples, commands, visibility, view, mode,
held contacts and pad status. Call `dispose()` on teardown.

## Pilot controls

- **Guided approach** aligns, closes and brakes. **Capture** requires the
  live ready flag and an explicit press. **Pace** changes steps per frame.
  **Brake** matches motion. **Abort** backs away and brakes.
- In **Manual**, use **Align** for the nose. Hold W/S for in/out, A/D for
  left/right and Q/E for down/up, or hold the six **Move** buttons. Release
  to coast. The diamond shows the ship relative to the centre line. Its
  position clamps at the rim. The inner ring marks 0.65 m. Offset and drift
  include direction arrows. Pulse towards centre, brake early and coast in
  below 0.2 m/s.
- Tab and Enter or Space operate native buttons. On a neutral standard pad,
  use D-pad up/down to focus, A to activate and B to brake. The left stick
  translates across the port. LB goes out and RB goes in.
- **Quote transfer** displays elapsed time, fuel to 0.01 kg and delta-v.
  Smaller positive costs show `<0.01 kg`. Choose **Confirm transfer** or
  **Cancel transfer**. A refusal keeps the pilot's message visible.
- Aboard, **Service ship** fills the tank and restores hull and shield at
  no charge. Choose Ivory, Cobalt, Vermilion or Graphite and one of Standard,
  Spectrometer or Relay. Save via Flights. **Depart** is the only exit from
  the berth. The host supplies service and departure availability.
- The base predates Payload. At integration import
  `spectrometerBonusPercent` and `relayDiscountPercent` from
  `src/game/payload.ts` in place of the two matching local numbers.

## Boat evidence

On `bx_te9ryt59`, typecheck and scoped ESLint and Prettier passed. The
following command passed 24 cases across Chromium, Firefox and WebKit.
The fixture builds the actual panel in memory and supplies display states
and a command recorder. It exercises touch, keyboard, a simulated pad,
interrupted holds, confirmation, lockouts, fitting combinations and control
reachability down to 320 × 568 and 568 × 320. The home indicator check
simulates a 34 px inset.

```sh
DECK_CAPTURE=1 pnpm exec playwright test --config tests/port-deck/playwright.config.ts
```

The ignored `artifacts/expansion/stations/deck/` directory in the Deck
checkout also holds a separate Chromium WebGL2 run with SwiftShader,
`scene.json` and the local fixture in `rig/`. It used the Earth opening,
moving port, orbit stepper and pilot at 60 Hz with Orbit `1cb712ad`,
Jets `aa7dffa6`, Camera `7c15b607`, Yard `d8483417` and Skiff `9967f2e9`.

- Guided reached a 0.848 m ready gap on step 6546 with 17,945.91 kg
  remaining. See `scene-844-opening.png` and `scene-1440-ready.png`.
- Manual used Align, W, a coast to the brake cue, Brake, an E correction,
  Brake and a final W pulse. It reached a 0.762 m ready gap on step 11325
  with 17,940.65 kg remaining. See `scene-390-manual-brake.png`,
  `scene-390-manual-ready.png` and `scene-1440-manual-berthed.png`.
- Both routes used an explicit Capture and the real seat operation. See
  `scene-390-fitted.png` and `scene-1440-relay.png` for visible outfit changes.

The scene fixture uses a reduced header and a plain background. It drives
ticks directly and supplies the command handler, service response and
outfit state. The integrated host still needs checks for menu arbitration,
actual transfer and service accounting, save and restore, departure, full
scene composition and physical device input.
