# G119 · A different departure orbit at Shepherd

The OP61 Saturn probe on Boat `bx_m5npacg9` reproduced 16 refusals
where the only advice was “Even a full tank falls short of this
estimate.” All 16 were still refused when quoted with 18,000 kg in
place. The station planner offered a tow in every case. At the moving
berth two minutes after the quoted tow arrival, a serviced ship got a
ready quote for Titan four times, Iapetus six and Phoebe six.

The new hint names Shepherd, **Flights → Space stations**, **Service
ship**, **Depart** and **Move clear**, then asks for a fresh estimate.
It checks the existing price, station state and orbit, without running
another search. The whole orbit must clear the atmosphere and remain
inside Saturn's sphere of influence. To avoid diverting an inbound
ship, the hint requires a gap from each moon's orbital band greater
than four times that moon's sphere of influence radius. A refill
that fits in Sandbox still comes first.

## Reproduction and limits

For the lead's UI check, use the G16 ordinary-release record at
162520985.2295678 s with engine 3. Set a circular orbit 100,000 km
above Saturn at latitude and longitude 0°, heading 90°, with 3,000 kg.
Iapetus needed 7,780 m/s against 1,893 after margins. A full tank still
failed there. The berth quote projected 622.83 kg left.

In separate stock simulations at 21074220 s, I took the tow from
that same orbit for Titan and Iapetus, and from 300,000 km for Phoebe.
I ran Guided approach, Capture, Service ship, Depart and Move clear.
All three new quotes were ready with about 17,954 kg at departure.
Titan and Iapetus could spend the whole tank. Phoebe projected 109 kg
left. These checks ended at the new quote. They do not establish safe
arrival or a return fare.

## Jupiter

At 21086220 s with the stock engine and 12,000 kg, Callisto from
300,000 × 350,000 km and both Callisto and Ganymede from
3,000 × 500,000 km failed even at full fuel. All three priced after
the Stormwatch lift. Ganymede from the first orbit already fit a
full tank. Both ellipses cross Io's orbital band. A refused quote
provides a fuel deficit without the successful quote's `underway`
flag. Current distance from Io cannot rule out an upcoming encounter.
I kept the conservative guard. The three missed hints remain a known
limit until the planner can distinguish these departures reliably.

## Verification

All four new tests failed on the earlier advice. With the repair
142 tests passed across jumpReserve, jupiterAdvice, moonPass,
stormwatch, stormwatchDeparture, campaignHint and missionBrief.
The final seeded comparison changed only the advice in the 16 cases
above. The other 194 rows, including all 50 existing fuel hints,
matched the baseline. Full typecheck, scoped ESLint and Prettier
passed. I removed the temporary probe and confirmed Boat deletion
by 404. Browser checks and independent review remain with the lead.
