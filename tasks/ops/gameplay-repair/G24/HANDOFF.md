# G24 · Stormwatch high-orbit departure

> **Later changes**
> The berth now has [separate actions](../G27/HANDOFF.md).
> The quote explains that high orbit has no station. [G66](../G66/HANDOFF.md)
> also checks rapid taps on paid departures.

Based on `722b0dbc`. At the Jupiter berth, **Service ship** fills the tank
and enables **Quote high orbit** when departure is allowed. A ship already
carrying 18,000 kg can ask immediately. **Depart** keeps its normal release.

The held quote shows the altitude above Jupiter, skipped time, tug Δv,
fuel fee, fuel left and lack of free service. Only **Cancel** and **Confirm
departure** remain. Focus starts on Cancel. Escape cancels from the review
and restores keyboard focus to the offer. Repeated Enter cannot confirm.

## Verification

On Boat `bx_s6nwgevm`, all 45 cases passed with
`DECK_CAPTURE=1 pnpm exec playwright test -c tests/port-deck` across
Chromium, WebKit and Firefox. Typecheck, scoped ESLint and Prettier passed.
The 18 d 01:01:28 fixture fits without scrolling at 1280×800, 390×844,
320×568 and 568×320 with both 44 px actions in view. Tests also cover a
fractionally short tank, locked departure, regular transfers and emergency tows.

- Chromium desktop [berth](evidence/chromium-stormwatch-1280.png) and
  [review](evidence/chromium-high-orbit-1280.png)
- WebKit touch [berth](evidence/webkit-stormwatch-390.png) and
  [compact review](evidence/webkit-high-orbit-320.png)
- Firefox [landscape review](evidence/firefox-high-orbit-568.png)

These are isolated panel captures on Linux with simulated input and
supplied telemetry. The scene, native hardware and real G22/G23 flight
were outside this pass. After merging G21's approach edits, verify a
serviced Stormwatch departure with the integrated planner and controller,
including the 500 kg charge, advanced clock and return to free flight.
