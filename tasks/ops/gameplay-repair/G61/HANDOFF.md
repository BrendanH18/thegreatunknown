# G61 · Return to an unfinished Earth and Moon survey

Implemented in `65a4beb7` and `b1522a1c` on `afeb16f6` for RA45. The old objective repeated
**Autopilot → Fly to… → Earth** even after the flight computer priced an
unaffordable trip. The HUD now checks the ship, location, survey ledger and
available fuel. The flight computer still prices every transfer. Fuel,
upgrades, orbital mechanics, save records and mission requirements are unchanged.

## Pilot checks

In a production guest flight on Boat, resume the earned [G16 records](../G16/HANDOFF.md).
For the two Jupiter branches, abandon the active station mission through
Flights → Missions to expose the unfinished survey. Select Earth. Open
Maps → Autopilot → Fly to… → Earth. Then open Flights → New & saved flights
and expand Survey guide.

| Departure | Earth quote, m/s needed and available after margins | Other controls |
| --- | --- | --- |
| [Ordinary release](evidence/webkit-low-objective.png), Jupiter at 176,176 km, 17,953 kg | [14,650 and 6,645](evidence/chromium-low-quote.png) | [Survey guide](evidence/chromium-low-guide.png) describes the two 500 kg jumps and the wait in flight. The lift advice remains available when selecting Saturn. |
| [High orbit](evidence/chromium-high-quote.png), Jupiter at 6,000,000 km, 17,500 kg | 7,650 and 6,552 | Jumped to Lalande 21185, waited 61 seconds in flight, saw the [choice to survey or return](evidence/chromium-choice.png), then [reviewed Sol](evidence/chromium-sol.png) and returned to [Earth](evidence/chromium-earth.png). The autosave retained all five surveys and 16,500 kg. |
| [Shepherd release](evidence/chromium-saturn-quote.png), Saturn at 289,995 km | 10,720 and 6,645 | Depart → Move clear → Close station from the filed berth. The Navigator fare is 450 kg each way. [Jupiter](evidence/chromium-saturn-jupiter.png) had an enabled quote for 5,903 of 6,720 m/s, with an estimated 1,100 kg remaining. |

The Jupiter record has an unfinished lesson. On returning, Skip lesson
revealed the next survey objective, **Target the Moon**.

Open a fresh Earth flight, skip the lesson, and price Venus. The quote shows
5,375 of 6,118 m/s and 1,100 kg after margins. The no-station warning,
two 500 kg fares and Engage fit together on [320 × 568](evidence/webkit-venus-320.png),
[390 × 844](evidence/chromium-venus-390.png) and [568 × 320](evidence/chromium-venus-568.png).
The earlier consent requirement for stranding risk remains in force.

Without a drive, the guide can direct a pilot to scan Venus and collect
dust at periapsis. Check Autopilot → Coast to → Periapsis for a low pass.
The guide checks unspent earnings, one-time rewards, drive costs and
discounts. With a drive and both fares, Maps → Galaxy can take the ship
out and back. If only the return fare remains at another star, the HUD
and Survey guide explain the cooldown and the Sol choice. Selecting a
new survey puts that target first. Flight hazards and active scans have
priority. On a solar coast the guide checks fuel and manual controls
before pointing to the flight computer to review the selected route.

## Checks and limits

Checks ran on Boat `bx_mjhh2ezp` with its existing install. To repeat the
automated checks, use the project commands below.

```sh
pnpm typecheck
pnpm run bundle
pnpm exec vitest run src/game src/ui src/autopilot tests/autopilot tests/m6-progress
pnpm exec playwright test tests/e2e/transfer-reserve.spec.ts --project chromium --project webkit --workers 1
```

- All 833 Vitest cases passed across 53 files on `b1522a1c`. The broad
  journey test caught a reference to Earth in the guide outside Sol.
  The corrected return instruction names Sol and the fare.
- TypeScript, scoped ESLint and Prettier passed. The production bundle
  passed with Vite's warning about chunks larger than 500 kB.
- All 16 transfer dialog checks passed on Chromium and WebKit with one
  worker. A concurrent run hit a WebKit MiniBrowser process crash
  opening the Mars case. The serial run used the same code.
- The focused tests replay both Jupiter quotes with the real transfer
  solver. Other cases include a Mars service stop, stationless Venus,
  discounted fares, sequential purchases, unsafe approaches, manual
  controls on a solar coast, and separate Sandbox service.
- All eight temporary production checks passed on Chromium and WebKit
  with the `65a4beb7` bundle. They used the guest recovery helper, low
  detail and the lunar test clock. The clock advanced simulation ticks
  while the pilot used normal controls. The later text correction applies
  to the Survey guide opened away from Sol, which these captures omit.
- WebKit reported 99.8–99.9% visibility for the objective text when the
  temporary probe required exactly 100%. The rerun used the onboarding
  suite's 99% threshold and the captured text is fully readable. The
  committed dialog test requires 100% visibility for all three elements.
- A stop at Mars or Jupiter depends on the departure date and ship. The
  HUD does no route search. A separate patched-conic probe of the G16
  high orbit found a refused Mars quote at the saved epoch and reached
  Mars with about 32 kg left after advancing the orbit by 1,250 days.
  The probe offers no minimum wait or guarantee of a viable window.
- The lead owns integration of the Sol trade-in eligibility change and
  the G62 stock Venus flight. This branch consumes the existing
  `driveTrade(j)` result. No hosted service, native Apple device, GPU
  benchmark or account sync was exercised.
