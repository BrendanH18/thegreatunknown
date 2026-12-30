# G124 · Fuel check before orbital Approach

In the lead's Chromium flight a stock pilot arrived at the Moon with
3,908 kg. Approach left 3,800 kg after giving up on the hover.

I started a stock Sol ship in a circular 107 km lunar orbit at the
standard arrival epoch, seed 1. On Boat `bx_u8x3u25x` at `5bc1f5f4`,
the computer completed two burns and returned to orbit with 3,797 kg.
The flight message explained the shortfall. The landing deck only said
“Orbital descent ended · check your trajectory”.

The same start now shows **Not enough fuel to hover and return** on
the deck. After 70 seconds the ship still has all 3,908 kg. The computer
started no program, planning slice or burn. A separate 3,800 kg case
retains the pilot's 40% throttle. Refusing during an armed countdown
preserves both the guidance and the planned burn.

## How it works

The [flight computer](../../../../src/flight/autopilot.ts) checks the
orbit and the ship's current Δv before it cancels guidance or clears
the plan. The [descent program](../../../../src/autopilot/surface.ts)
shares the quote's early estimate of braking, one minute of hover and
the climb to parking orbit. The shortcut uses orbital energy before
the first burn and assumes dry mass for the climb to keep the estimate
optimistic. It does no terrain search or rehearsal. At 7,300 kg the
stock engine falls short while the upgraded Sandbox engine qualifies.
The full quotes and independent deck requests agree in both cases.

Marginal trips can still fail after manoeuvres or a changed approach.
The computer retains its stop alert separately from the flight message
consumed on the previous tick. The [deck](../../../../src/flight/landing.ts)
shows the reason for five real seconds with the existing priority for
safety warnings. The late failure test reduces fuel to 3,800 kg after
a full-tank departure burn to exercise the actual reassessment and
return to orbit.

## Verification

Four new [regressions](../../../../tests/landingRefusal.test.ts) failed
on the original code. All 18 cases in that file passed after the fix,
including the two additional engine comparisons. The
[stock delivery journey](../../../../tests/landingJourney.test.ts)
flew from Meridian, refuelled at Far Lantern, lowered the orbit to 104 km,
flew Approach to an 8 m hover, collected a sample and returned to the station.

The final run passed all 211 tests across landingRefusal, landingJourney,
descentWarnings, panelDescent, autopilot/local, autopilot/surface,
flight/autopilot and flight/actions. Project typecheck, scoped ESLint
and Prettier passed. Boat returned 404 after sandbox deletion.

The unit tests use flight physics and controls without a browser.
The lead owns the live tutorial journey, layout checks and independent
review. No UI styles, shared contracts, save formats or flight costs changed.
