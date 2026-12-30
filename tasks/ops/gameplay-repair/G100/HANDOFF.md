# G100 · Refusing a landing request without cutting thrust

## OP36 reproduction

The lead's three 60 Hz probes ran on Boat `bx_gupp9nrh` before and after
the changes. The starting checkout was `04e36180` over snapshot `36f2aca2`.
The probes log the outcome. The [flight tests](../../../../tests/landingRefusal.test.ts)
assert the controls and flight behaviour.

| Request and starting state | Before | After |
| --- | --- | --- |
| To orbit after five seconds of a 25 m Moon hover, 1,500 kg at start | Manual, 0% thrust, hard landing after 5.6 s | Rate kept 5.06% thrust on the next tick. Still hovering 25 s later. |
| To orbit from the same Mars start with 5,000 kg | Manual, 0% thrust, hard landing after 3.7 s | Rate kept 16.94% thrust on the next tick. Still hovering 25 s later. |
| Approach during Level braking over Mars, 6,998 m pad gap and 212 m/s down | Manual, 0% thrust, hard landing | Level kept 100% thrust and arrested the fall. The deck explains the 5 km limit. |

The Mars probe starts in a 60 km orbit, holds retrograde and brakes
until tangential speed falls below 230 m/s. It selects Level, applies
full throttle at the HUD alert and requests Approach below 7 km.
The permanent test starts at the braking point and checks Manual too.

## Changes

- `72a45ddd` checks the first local command with a separate landing
  pilot before releasing control. The orbital computer shares the
  descent program's entry checks before taking over. Valid transfers,
  subsequent aborts, empty tanks, steering, Cut and Disengage retain
  their normal behaviour. No changes to dynamics, fuel costs or saves.
- `4757e5d4` adds optional `LandingDisplay.refused`. While true,
  `message` explains a refusal for up to five real seconds. Impact
  and low fuel messages take priority. The deck shows the reason once
  beside the live instruments when clear of warnings. With a safety
  warning it leaves the reason in the scrollable controls.
- The lead owns the shared interface notes, integration with G99's
  braking warnings and independent review.

## Verification and limits

The final Vitest run passed 221 repository tests and the three OP36
probes. It covered flight actions, orbital and surface guidance,
landing journeys, warnings and 12 new refusal cases. These include full
18,000 kg tanks on Titan and Venus, low Approach hover, held throttle
release, rate targets, pace, actual fuel exhaustion and orbital handover.
The build with TypeScript, scoped ESLint and Prettier passed. Vite
reported its large chunk advisory.

The [panel test](../../../../tests/landing-deck/panel.pw.ts) passed in
Chromium, WebKit and Firefox. All 15 panel cases passed in Chromium.
An initial concurrent panel launch hit Vite's server lock. Running the
suite separately resolved it.

On the production bundle in Chromium, open
`/play?seed=1&body=titan&lat=15&lon=112`, then choose Auto → To orbit.
The reason previously appeared below the visible controls at 320 × 568.
The corrected [320 × 568](titan-320.png), [390 × 844](titan-390.png)
and [1280 × 800](titan-1280.png) views show it beside a 13.5% throttle.
The ship held 25 m for seven more simulated seconds. Cut then gave 0%.
The short phone still has a scrollable button bank. The probe used
Low detail at 0.5 scale and the lunar animation clock. An initial
sequential desktop check saw the normal Rate message again by the
time it read the second field. Sampling both fields together verified
the refusal appeared once before it expired.

No physical device, hosted flight, full project suite or combined G99
build was tested here. Boat deletion was confirmed by a 404 on lookup.
