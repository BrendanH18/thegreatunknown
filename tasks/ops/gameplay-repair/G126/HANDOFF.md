# G126 · Landing controls during guided flight

The [original descent](../lead/landing/tall-descent.png) and
[climb](../lead/landing/tall-climb.png) show 90.0% and 100.0% on the deck.
The contradictions were **Manual** selected and **Engines off** below a
powered throttle. On `1229e8bf` in Chromium I also found that tapping
Manual left Autopilot flying.

I started the shared Moon approach at 15° N, 112° E, tapped Cut, closed
the deck, switched to cockpit and engaged each program. At 390 × 844 I
reopened Landing controls, Controls and sound. I read the instruments
three times, allowing 200 ms for each reading. Across 336
simulation ticks the descent throttle moved from 90.0% to 8.0% and fuel
fell from 17,940 to 17,823 kg. The climb held 100.0% as fuel fell from
17,252 to 16,976 kg. Both false cues persisted across those 5.6 seconds.
I could not reproduce a sustained disagreement between throttle gauges.

## Changes

The [flight deck](../../../../src/flight/landing.ts) retires the old Cut
or manual takeover message when guidance starts, even while closed. Power
from trim or held input also clears Cut. Safety and refusal messages keep
their priority. The [panel](../../../../src/ui/landing.ts) shows Autopilot
or burn Guidance immediately when it owns an otherwise manual deck.
Selecting Manual now sends the existing takeover command and cuts thrust.
Opening the deck alone leaves guidance running. Direct orbital Approach
keeps its own label and controls.

The existing 10 Hz sampling and throttle source are unchanged. A climb
can command zero thrust during a turn. Pausing external guidance clears
the live controls and both gauges read zero. Resume restores guidance.
The tray rounds to whole percentages and the deck shows tenths.

## Verification

On Boat `bx_57v5w84m` with the assigned dependencies and a fresh bundle
I captured [WebKit descent](descent.png) and [Chromium climb](climb.png).
Both show the correct controller, unselected Manual and live power.

- Project typecheck, scoped ESLint and Prettier passed.
- 191 Vitest cases passed across landingRefusal, landingJourney,
  heavyDescent, descentWarnings, panelDescent, landingRisk, actions and
  flight/autopilot. The [new tests](../../../../tests/landingRefusal.test.ts)
  compare delivered power with the live controls through steering,
  check fuel use and verify a zero-thrust handover.
- All 51 [panel checks](../../../../tests/landing-deck/panel.pw.ts) passed
  in Chromium, WebKit and Firefox, including takeover at zero throttle.
- Both existing `steering leaves` flights passed in Chromium and WebKit.
  A separate temporary probe on Boat repeated both at 390 × 844 through
  pause, resume and a real Manual tap. In both engines the guidance tray
  closed, Manual became selected and throttle fell to 0.0%.

Boat returned 404 after deletion. These are emulated touch runs.
The lead owns the combined flight checks
with G125 and independent review. No CSS, Auto handler, public contracts
or flight dynamics changed.
