# G48 · Stop rotation during a powered manual landing

> **Later changes**
> The original frames used Target for automatic steering. The
> [current Level indicator](../lead/touch-recovery.png) names the assist.

Use alongside G47 (`b1eb70e0`). Stop rotation selects the landing deck's
Level assist when the pilot has set manual trim. The left trigger, Z and
the touch button share this path. Level steers upright and counters drift
while the pilot keeps control of thrust. It does not hold altitude. Rate
remains available for that job. Steering takes back control immediately.

The game confirms **Level on · Throttle unchanged**. Other heading
commands leave the trim in place and point to Stop rotation. Existing
guidance, pause, gear preparation and settling block the switch. With
no trim, Damp remains an ordinary attitude command and cannot start
main thrust. Gamepad settings explain the exception.

## Moon replay

On Boat `bx_59yy53ff`, use seed 1 at 15° N, 112° E. In the flight actions
fixture, fly Rate for 120 ticks at 60 Hz. Pitch fully for 30 ticks, release
for 15 ticks and request Damp. Both ships were spinning at 7.162°/s with
3.58° tilt and 0.0275 m/s drift at the request.

| Ten seconds after Damp | Spin | Tilt | Drift | Pad gap | Throttle |
| --- | --- | --- | --- | --- | --- |
| `97ddae1c` | 7.162°/s | 75.20° | 9.692 m/s | 12.81 m | 16.21335% |
| G47 + G48 | 0.044°/s | 0.005° | 0.0034 m/s | 25.04 m | 16.21333% |

Throttle stayed constant within each run. The small difference comes
from G47 setting trim for the current mass. Level arrested the initial
spin in half a second and then turned back toward vertical. Recovery
spent 89.64 kg in ten seconds. The ship was climbing at 0.026 m/s.

## Browser checks

From `/play?seed=1&body=moon&lat=15&lon=112` in a low-detail guest flight
at 0.5 render scale, the Chromium captures show the following.

* [Keyboard, 1280 × 720](keyboard-recovery.png) — choose Level, press
  W and let tilt build after release. Z steadies the ship. Space takes
  over at full thrust and release returns to zero.
* [Left trigger, 320 × 568](phone-level.png) — move the left stick and
  click L3 during Rate, centre it and squeeze the left trigger. Level
  engages with the same trim. The east button still cuts thrust.
* [Touch, 390 × 844](touch-recovery.png) — close the deck, open Controls,
  tap Pitch ↑ and Stop rotation. Reopen Landing controls through Flights
  and check Level and the throttle setting.

These used software graphics, emulated touch and a standard pad supplied
through the Gamepad API. Physical controllers and native phones remain
untested.

## Verification

The production build, TypeScript, scoped ESLint and Prettier passed.
All 134 tests passed across actions, landing journeys, gamepad input
and Autopilot, including the first command after resume. Three additional
Boat probes confirmed heading lockout at a station and in the berth,
on foot and with dry manual trim.

The extra station journey suite passed 29 of 30. The quote assertion
at `tests/portJourney.test.ts:355` in the assigned base expects
“Have 0 m/s” where `src/flight/portControl.ts:402` already displays
“Flight held · Ship has 0 of 26 m/s”. Reported to the lead.

All 18 landing-holds checks passed across Chromium, Chrome and WebKit.
An initial keyboard probe waited for an advisory after a higher-priority
tilt warning replaced it. The test now checks the advisory at the initial
takeover and reads the tilt to decide when to press Z.
After adding the gear preparation guard, I rebuilt and repeated all three
recovery paths on Chromium and WebKit. All six passed.
