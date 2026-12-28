# G108 · Braking risk on a solar coast

Both extreme approaches in OP45 still missed with the clock set correctly.
The pilot saw an orbit and an estimated high point. Autopilot stopped at
the planet's sphere of influence after the first correction, with almost
all the fuel still aboard. These were synthetic hyperbolic paths around
the Sun. I did not reproduce an unwarned miss from an ordinary departure.

The lead approved the warning change in `b7157d17` on `d034d8d4`.
The price uses an
approximation for how much speed a long burn loses while the path turns.
For an accepted unbound approach already in the star's frame, the quote
now checks one nominal sphere entry with the flight's sliced capture
solver. The predicted parking radius and excess speed fix the entry
velocity. The ship has spent the quoted correction allowance and can use
even the onward fuel to brake. A stop replaces the orbit prediction with
**Capture at risk · You may fly past with too little fuel to brake**.
Quotes already carrying that warning skip the extra check.

The quote stays available at the same price. Exploration still requires
consent below one fare. With one fare left, the Jupiter advice now says
**If you reach orbit** without a checkbox. Sandbox keeps free service
and no checkbox. No guidance, controls, physics or saves changed.

## Corrected replays

Use `createShip('sun', state)`, 6,000 kg dry mass and engine 3. The rows
give the starting epoch in seconds, position in metres and velocity in
metres per second. Jupiter's original probe had advanced the clock by
9,610.6987152153 s relative to the ship. I subtracted that time.

| Target | Epoch | Position | Velocity |
| --- | ---: | --- | --- |
| Uranus | 64806024.671421655 | 2407217388989.9966, −1793948988990.133, 15809225323.700407 | 9787.925240337177, 17657.939989978728, −11304.428538685172 |
| Jupiter | 332485246.2958839 | 742829978946.3131, −153637787035.57565, −37616431192.483505 | −1782.3829024916188, 38028.766617711255, 10676.718635693933 |

Start with 16,423.38288603104 kg at Uranus or
`6000 * Math.expm1(3722.694771870641 / engineExhaust(3))` kg at Jupiter.
Step one frame at 60 Hz, ask for the transfer, close the refusal and
fly one second. Both suggested **Service → Refuel**. Use the Sandbox
journal, `trackFlight`, `serviceSandbox('refuel', …)` and `restoredShip`.
Check the replacement has 18,000 kg at the same time, position and velocity.
Fly one more second and request and engage a fresh estimate.

| Target | Original orbit estimate (km) | Quoted (m/s) | Estimated fuel left (kg) | Spent (m/s) | Actual fuel left (kg) |
| --- | --- | ---: | ---: | ---: | ---: |
| Uranus | 1,522 × 2,950,410–6,341,546 | 6,729.48 | 0 | 2.07 | 17,989.76 |
| Jupiter | 4,195 × 6,016,967–7,022,460 | 6,340.93 | 500 | 58.63 | 17,711.89 |

Both pilots now see the flyby warning before engagement. Both still see
**Flying past … too fast to stop** on arrival. At Jupiter the estimated
minimum at entry was 5,988.92 m/s against 6,645.85 m/s after steering.
The finite burn solver reported a 772.19 m/s overrun. Refilling again at
entry could not save either pass.

The [regressions](../../../../tests/autopilot/solarCapture.test.ts) use
shorter inputs. Aim at sphere entry at 60,000,000 s, propagate both state
and epoch back 20 days and use 17,780 or 26,870 m/s excess. The original
quotes failed both risk assertions. The new tests also compare the
cockpit quote to a generator interrupted by a different ephemeris sample
at every yield. Slower approaches at 7,000 and 12,000 m/s retained the
orbit estimate. Separate flights of those controls reached orbit with
1,137.85 and 1,135.71 kg respectively.

## Departures and solar restarts

Fly to the first solar coast, disengage, advance one second and reopen
from ship and clock with the same engine. All six serialized restart
quotes matched the original build exactly. The outcomes and remaining
fuel agreed to 0.01 kg.

| Departure | Target | Restart quote (m/s) | Capture warning | Outcome | Fuel left (kg) |
| --- | --- | ---: | --- | --- | ---: |
| Stock Earth, 12,900 kg | Mars | 1,259.57 | Yes | Orbit | 31.84 |
| Stock Earth, 10,500 kg | Venus | 978.85 | Yes | Orbit | 32.01 |
| Stormwatch lift +1,600 days | Saturn | 670.51 | Yes | Needed 618 m/s with 614 left | 809.17 |
| Stormwatch lift +1,800 days | Saturn | 341.77 | No | Orbit | 28.54 |
| Mars parking orbit +544 days | Jupiter | 1,357.57 | No | Orbit | 1,151.73 |
| Same solar coast after Sandbox refill | Jupiter | 5,912.33 | No | Orbit | 1,135.75 |

The Earth fixtures set starting fuel. The Saturn starts advance the
[earned high orbit](../G16/evidence/high-orbit.json) and epoch together.
Mars uses `parked('mars', arrivalTime + 544 * day)` with engine 3. The
refill branch adds one second before the quote. After service the high
point was 283,448 km versus an estimated 257,888 km. The flight model
explains that corrections can move the final orbit outside the range.
The new check still estimates the approach. It cannot guarantee an
orbit, its shape or the final fuel.

## Verification

The probes ran on Boat `bx_49w3usfq` with the supplied dependencies.
They used the cockpit, actions, clock, guidance and stepper. The temporary
Sandbox harness selected Sandbox progression and restored the service
record directly. No browser, menu interaction, account, persistent
archive or live service was involved.

- `pnpm run typecheck`, scoped ESLint with zero warnings and Prettier passed.
- `pnpm exec vitest run src/autopilot src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot --exclude tests/autopilot/g108.test.ts --maxWorkers=2`
  passed 466 tests in 17 files. The exclusion was the temporary replay
  probe running separately. All tracked tests in those paths ran.
- The sandbox was deleted on 28 December at 12:24 UTC. Its lookup
  returned 404.
