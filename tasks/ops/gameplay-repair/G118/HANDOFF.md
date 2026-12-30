# G118 · Station advice for moon transfers

On `bx_cu7mexwm` with the source delta through `e48e93c5`, eight new
cases failed on the old advice. The original quotes and fuel charges
are unchanged.

## Shepherd

At 12,000 s, 600,000 km above Saturn in an equatorial prograde orbit
with 3,000 kg and engine 3, Hyperion needed 2,370 m/s against 1,893.
Refuelling in place worked. After the quoted tow, a full ship at the
berth needed 6,920 m/s against 6,654. Exploration now warns that docking
changes the orbit. Sandbox keeps its in-place refill.

I also checked full ships seated at Shepherd at 12,000 s plus 0, 10,
50, 365 and 1,250 days, with engines 0 and 3. Hyperion, Tethys, Dione
and Rhea fell short on all ten combinations per moon.
All four had prompted the same misleading advice, so they share the
warning. Titan, Iapetus and Phoebe were ready in all ten checks each
and retain the fuel suggestion.

## Stormwatch

At `arrivalTime + 12000`, both the original and full ships were refused
for Callisto from 360,000 km with 12,000 kg at engines 0–2 and Ganymede
from 3,000 × 300,000 km with 11,000 kg at engine 3. All four received
tow and high orbit quotes. After the 500 kg fee, the new quotes were
ready with 1,883–2,722 kg projected for Callisto and 1,208 kg for Ganymede.

The Ganymede ship could afford ideal escape. The Callisto orbit fell
inside Io's swept band. The hint now checks the orbit independently of
escape cost and allows a circular orbit in that band when over two
spheres of influence from Io. A close encounter, an eccentric crossing,
an unsafe periapsis, an unbound approach and a depleted high orbit
retain the existing fallback.

These are planner checks. Tests constructed a serviced ship at the
moving berth two minutes after the tow arrival. They did not fly the
approach or prove a route at every epoch. The pilot must recheck the
route. Browser captures and independent review remain with the lead.

All 133 tests passed across jumpReserve, jupiterAdvice, stormwatch,
moonPass, campaignHint and missionBrief. Full typecheck, scoped ESLint
and Prettier passed. Boat deletion confirmed by 404.
