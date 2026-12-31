# F5 · Fuel warnings and the tow

At Sol station worlds the HUD projects five seconds at current thrust and
heading, fuel permitting, with periapsis fixed. Nodes, guidance, Autopilot
and targeting another body suppress this warning. Quotes and physics are unchanged.

## Flying the evidence

O6 saves, prograde, Space held at 1×. First warning sampled at 60 Hz,
then release two seconds later and quote.

| Start                            | Warning           | Cut     | Quote                  |
| -------------------------------- | ----------------- | ------- | ---------------------- |
| Earth E04                        | 219.80 s, 6043 kg | 5935 kg | Free tow               |
| Earth, 8 s coast and Damp        | 219.83 s, 6042 kg | 5933 kg | Free tow               |
| Moon O1-1015, aligned            | 20.47 s, 3098 kg  | 2993 kg | Transfer costs 1299 kg |
| Same Moon, starting with 1600 kg | 14.02 s, 859 kg   | 754 kg  | Free tow               |

Fresh Earth, default heading, warned at 224 s, 5818 kg. Cutting at
5709 kg still got a tow. The original Moon ship can pay.

Chromium HUD readings vary by a refresh. Confirmed free tows after
6041 → 5931 kg at Earth and 847 → 741 kg at the Moon.

No departure warnings in a 60 s Earth raise, the 10 m/s lesson, manual
Moon landing, climb to 80 km or deliberate escapes targeting Moon and Earth.
Replaying M03–05 kept impact risk alongside low and empty fuel, then got
“Too low for the tug”.

## Wiring outside F5

- `src/ui/index.ts` prioritises HUD warnings.
- `src/flight/journeyPanels.ts` checks the current slot and forwards its
  header via the menu request. `src/flight/play.ts` connects the panel.
  `src/ui/flightMenu.ts` clicks the existing button after fresh inspection
  of the same revision. No new load path.
- Tests in guide, meeting, descentWarnings, compact-flight, flight-recovery
  and flight-warnings.

## Verification

Before, both burns escaped unwarned. Low fuel and tug refusal tests failed.
After, typecheck, ESLint, Prettier, bundle and 434 unit and integration
tests passed. All 18 Chromium/WebKit cases passed across runs, including
checkpoint absence, cancellation, loading and station service.
Checked 1440×900, 390×844 and 844×390. No physical devices or live accounts.

## Proposed PROGRESS.md text

“Manual thrust warns before leaving tow range. Low fuel appears during
burns. Empty tanks keep recovery advice. A refused tug offers the usual
checkpoint confirmation when one exists.”
