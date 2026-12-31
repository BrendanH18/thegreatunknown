# D08 · Choosing the arrival planet

**Do it, but drop the interim step.** "Suggest varied systems first" can't work
alone. World 1 forms at 0.16–0.68 of the star's scaled distance. Oceans need
1.00–1.09 and ice needs 2.7 (`formation.ts`, `planetary.ts`). So the usual
arrival is rock at 320–660 K around any star. Variety needs the choice.

The game was not run. *Est.* marks my arithmetic on typical worlds.

## 1. What the player sees

1. **Browse stars → Survey targets.** Each row names a world: "TGU 10,0,0 2 ·
   Ice world". The rows mix kinds.
2. **Review jump** adds one group to the present dialog:

   > Jump to TGU 10,0,0 2?
   > Cost 500 kg · Aboard 17500 kg
   > **Arrive at**
   > ● World 1 · Rocky  ○ World 4 · Ice  ○ World 6 · Gas giant
   > Ice world · 118 K · 2 moons

   - The last line describes the selected world. If its moons cost more than the
     fuel left: "Moons out of reach from this orbit".
   - Only worlds with a safe orbit are listed. With no choice: "Arrive at Earth"
     or "Arrive in orbit around the star".
   - Autopilot's chips (`O1/66-shortfall.jpg`), three across on desktop, two on a
     phone, 44 px high. The list scrolls. The buttons stay visible.
3. **Arrival.** The log now reads "Arrived at TGU 10,0,0 2 · assisted orbit ·
   drive cooldown 27 s" (`O4/61-sixth-orbit.jpg`). Change it to:

   > World 1 · TGU 10,0,0 2
   > You can land on its moon, World 1 a

   Line two needs an airless moon that passes `fieldWorld` and a transfer that
   fits the fuel aboard with the usual 1.4 margin. Name the cheapest.
4. **The new sun.** Arrival is 35° from local noon, so the sun stands about 55°
   up, out of frame (`O1/64-binary-arrival.jpg`). Start about 78° west of noon,
   heading towards it: a low sun ahead, long shadows below. At O1's second star
   the disc would be about 6° wide (*est.*), twelve times ours. Don't promise two
   suns: O1's companion was 701 AU away.

## Which planets, and can the ship leave?

The present test (`jumpArrival`) suits any planet: orbit inside 30% of the
sphere of influence, below rings, clear of moons. Outer planets have more room
than World 1.

| Arrival, *est.* | Escape alone | Leaving by engine |
| --- | --- | --- |
| Rocky, 400 km | 3.1 km/s | Moons, yes. The five quoted planet trips needed 7.2–18.2 km/s |
| Ice, 400 km | 2.1 km/s | Moons, yes. A neighbour sometimes |
| Gas giant, about 500 km | 5–12 km/s | Usually no. A moon needs 6–23 km/s |

A full tank gives 6.1–6.7 km/s. **Every arrival can leave by jump** if a fare
remains, and today's "You could be stranded" warning covers that. Only about
one ice planet in eight is small enough to land on and climb back from.

## Value and cost

**Same fare.** Outside Sol, no quoted planet trip fitted a tank, so no flight
loses its value. One fare still buys one new planet, so earnings don't change.
Keep what is worth flying:

- Sol always arrives at Earth, and the home system at its start world.
- Moons are never arrivals.
- Another planet of the same system costs two fares.

## 2. Smallest version

1. The choice in Review jump, for systems other than Sol and home.
2. Survey targets that name and preselect a world.
3. A return mission preselects its world, or that world's planet for a moon.
4. The arrival line with the landable moon.

Leave out the sun view (small, separate) and a higher orbit at giants. At 3.5
radii moons cost 1.4–9.6 km/s (*est.*), but scan and dust are out of range.

## 3. Where it goes

- `autopilot/orbits.ts`: `jumpArrivals()` returns every safe planet, and only the
  start world where IDs contain `/start/`. `jumpArrival()` stays its first entry.
- `journeyOrbit.ts`: `insertion(…, arrivalId?)` rejects an ID not in that list.
- `atlasRoute.ts`: `fare()` adds `arrivals` to `JumpQuote`. `focusSystem(system,
  body)` carries the mission's world from `missionOffice.ts`.
- `atlas.ts`, `atlas.css`: the chips. The `jump` action gains `arrivalId?`, passed
  through `journeyPanels.ts` and `journey.ts`.
- `surveyDestinations.ts`: return star and world, preferring kinds not yet listed.
- `missionLaunch.ts` (four uses) and `missionBrief.ts` (one) assume the first
  planet. A listed world is now its own return.
- `journeyRecord.ts`: the arrival line.

**Saves:** no new field, no version change. A save already holds the ship's
planet and position, and `history.ts` accepts any planet of that system. Old saves
stay valid, and older builds should read new ones. Test that.

## 4. What could go wrong

- **Biggest: advice that assumes World 1.** A pilot at World 4 could read "The
  return jump arrives at World 1" or be refused fieldwork. Change all five uses
  together.
- A stale choice. Check again at departure, before fuel is spent.
- Ice and giants near generated stars appear in no capture. Look first.
- Promises kept: "A return to Sol comes out at Earth." "A route selects a
  destination and leaves jump approval with the pilot."
- Promise changed: the menu "cannot alter the system, insertion or fuel
  calculation" (`journeyPanels.ts`). It would now pick from a verified list.
  Record that.

## 5. How to know that it worked

- **Before building**, on Boat: count safe arrivals by kind over 300 systems, and
  photograph one ice, ocean and giant arrival. If they look alike, do D07 first.
- Tests: every listed world passes `checkOrbit` and coasts ten orbits clear of
  ground. Sol and home stay fixed. A forged or stale ID costs nothing. Long way
  home, accepted at World 4, returns there. Saves survive export and
  cloud. Dialog at 390 × 844, 844 × 390 and by keyboard.
- Watch a person make three jumps. Do they change the world unprompted? Can
  they tell the three apart?

## 6. Whether to do it

Yes. **Medium**, mostly mission advice and its tests. The arrival line can ship
first. This brings ice, giants and, in one system in fifteen (*est.*), an ocean.
