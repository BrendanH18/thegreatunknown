# Flights and automatic saves

The flight menu shows the active flight’s `MenuSample.autosave` in
`.flight-menu .autosave`. It is a polite status region that takes no space
when empty. Work and errors still appear in `.notice`. Each mode retains
its own `.row[data-slot] .record`, Load and Export controls. The menu no
longer issues a manual save or calls the transfer receipt handler.

New flight and landing practice name the autosave at risk. When a slot
is available, the confirmation shows its details and explains that the
previous flight can be restored. Cancel has focus. A change to the slot’s revision,
seed or time dismisses the review. Starting after a crash still warns
about the autosave. Damaged saves retain the separate fingerprint review,
export and preserved copies.

At a berth, **Flights** opens the flight menu directly. The toolbar also
has a **Flights** button. Scope the berth action to the **Station controls**
region or `.dpFlights` in integrated tests. The Moon course, field mission,
landing practice and Earth Return guidance now refer to backups, automatic
saves or flying the ship.

## Checks on Boat

Isolated checkout based on `678e2be5`. Boat confirmed sandbox
`bx_2vd7hseb` stopped after verification.

- `pnpm run build` passed all three TypeScript checks and Vite bundling.
  Vite reported its existing large chunk warning. ESLint and Prettier
  passed on the changed code.
- 63 Playwright cases passed across Chromium, Chrome and WebKit for
  `flight-menu.spec.ts`, `flight-menu-preserved.spec.ts` and
  `practice-landing.spec.ts`. Coverage includes focus, cancellation,
  status updates, stale reviews, slot damage, exports, launch seeds,
  shared preview controls and touch landing confirmation.
- 30 station panel cases passed across Chromium, WebKit and Firefox,
  including keyboard and touch activation of **Flights**.
- All 17 mission briefing tests passed.
- A production build opened `/play?seed=42&body=moon` in Chromium at
  1280 × 800 and 390 × 844 on Boat’s software WebGL2 backend, Low at
  0.5 scale. Both runs opened **Import & restore**, cancelled a new
  Unknown flight and landing practice, returned to the flight and backed
  out of **Earth Return → Fresh orbit**. The three rows remained empty
  after the menu checks. Both runs retained the link without page errors.
  [Phone Earth Return confirmation](phone-earth-return.png)

## Screens

The following are isolated UI fixtures on Boat with sample status text and
flight details. Phone sizes use emulated touch. The captures show the
menu and controls without a rendered flight scene.

- [Desktop saved flights, Chromium at 1280 × 800](desktop-saved.png)
- [Shared preview, Chromium at 390 × 844](phone-saved.png)
- [Paused autosave with a separate notice, Chromium at 390 × 844](phone-paused.png)
- [New flight review, Chromium at 390 × 844](phone-start.png)
- [Landing review, WebKit at 568 × 320](short-landing.png)
- [Berth controls, Chromium at 390 × 844](phone-berth.png)

## Integration

The flight owner supplies the status text and controls writes, cloud sync,
resume and protection of untouched previews. The fixture checks that
browsing and cancelling send no commands. It cannot establish persistence.
The integrated tree supplies the optional status field directly.
The gameplay journeys use the updated wording.

- In `tests/e2e/port-flight.spec.ts` select **Flights** inside the station
  controls at the berth.
- In `tests/m6-onboarding/burn.pw.ts` the Moon lesson explains that this
  device keeps the previous Sol flight.
