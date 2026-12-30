# G133 · Station crossings early in a lowering burn

The [G127 check](../G127/HANDOFF.md) estimated drift until engine cutoff.
On the 104 km Moon departure a pilot holding **Out** for 40 or 60 seconds
could see no warning, then hit Far Lantern about 8.5 or 10 seconds into
a 28-second burn. In the flight loop those departures used 423 and 502 kg
respectively between Engage and fender contact.

For ships that would drift too far for the old check, the quote now
projects the gap through alignment, checks that thrust can close it by
cutoff and estimates when the ship crosses the face of the fender. It
uses the right and up offsets and signed drift at that time. A possible
crossing adds a caution and leaves Engage available. The original hard
blocks and station physics are unchanged.

## Checks on Boat

At `0ecf5ac9` on `bx_echpv7sd`, five of nine new [flight cases](../../../../tests/portJourney.test.ts)
missed a caution. After the change all nine matched the fender when the
test flew the same quote directly through the flight controls.

| Departure | Manual jet hold | Quote | Fender contact |
| --- | --- | --- | --- |
| Moon to 104 km | Out 10 s | Block | Yes |
| Moon to 104 km | Out 20, 30, 40 or 60 s | Caution | Yes |
| Moon to 104 km | Right 13 s | Caution | Yes |
| Moon to 104 km | Right 16 s | Clear | No |
| Mars to 250 km | Out 32 s | Caution | Yes |
| Saturn to 100,000 km | Out 24 s | Caution | Yes |

All 162 tests passed across Autopilot programs, jump reserve, port
physics, port control, port journeys and port safety. Scoped ESLint
and Prettier passed. The build passed typecheck and bundled with the
large chunk warning.

On the rebuilt bundle, open `/play?seed=42&body=moon`, choose Flights →
Space stations → Manual and tap Pace twice. Hold S (Out) until the
opening speed reaches 2.5 m/s. Close the station, then open Map →
Autopilot → Change altitude and enter 104 km. A temporary Playwright
check confirmed the visible caution and enabled Engage in
[Chromium at 2.63 m/s](chromium-opening.png) and
[WebKit at 2.55 m/s](webkit-opening.png). Both passed the existing
[Move clear retry](../../../../tests/e2e/autopilot-station.spec.ts).
These were emulated 390 × 844 touch views at Low, scale 0.5.

Source, tests and captures matched the Boat files by Git blob ID.
Boat returned 404 after deletion at 16:35 UTC on 28 December.

## Limits

This is a local, straight retrograde estimate with initial main-engine
acceleration and constant drift in the port frame. Near the edge,
steering, changing mass and orbital motion can move the actual crossing.
The quote does not predict later encounters or take control from a pilot
who proceeds through a caution.

## Integration follow-up

OP80, OP81 and OP85 covered a pilot turning back after Move clear.
The lead found that an estimate at the front face alone missed a ship
hitting the side. A check ending at ignition could miss a later graze.
A quote taken alongside Far Lantern could also lose a valid warning.

The [integrated estimate](../../../../src/ui/autopilotPrograms.ts)
checks the interval within the fender radius against both end faces.
It includes the time spent aligning and estimates uniform acceleration
to match the burn's total travel at cutoff. It keeps the original hard
stop. The [flight regressions](../../../../tests/portJourney.test.ts)
cover ordering the burn before and after passing the face, from beside
the arrays and just before skimming them during the burn. All three
failed before the change.

On the lead's Boat `bx_ur9nc6dd` all 185 related tests passed. On
305 distinct departures from the reviewer's cases, the 189 cautions
and one hard stop all corresponded to fender contact when the dialog
was bypassed. None of the 115 clear departures touched the station.
These cases exercise the initial departure. An estimate at the limits
of the fender can still differ from a later flight.

### When Move clear stops

OP86 cautioned that a ship drifting towards the arrays could touch
the fender as it tried to stop. The fender returns control to Manual.
On `bx_s9sxxgmq` the lead repeated the 22 s coast above and selected
Move clear. The old message asked for another approach. In this case
only, the new message asks for Move clear again. The second attempt
matched the port's speed clear of the arrays without a second contact.

All 114 journey, port and altitude tests passed. In Chromium, WebKit
and Firefox the new panel check initially compared the whole status
area with the one-line message. The separate closing speed limit
appeared there too. The corrected check verified both lines and the
enabled button in all three engines. The other 54 panel tests passed
on the first run.
