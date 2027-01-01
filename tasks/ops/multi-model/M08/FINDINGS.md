# M08 · The Great Unknown and Sandbox

Reviewed `891ea1ccd23b971aab9f91694ed4cf4254b1c78d` on Boat
`bx_vk8a2dmh`. The browser runs used the production build, fresh guest
profiles and Playwright Chromium with software WebGL2. Source references
below are to the tested revision.

## Confirmed

### M08-1 · Rough · The ship disappears when starting landing practice on Ariel

1. Launch Sandbox from the homepage. Use seed 1, Low or Medium graphics,
   the default chase view and a 1280 × 800 viewport.
2. Choose Flights → New & saved flights → Landing → Ariel → Sunlit site
   → Practice landing → Start flight. Leave the camera alone.
3. Watch the first hover and the transition to detailed terrain. Mark
   gives 15° N, 102° W for this site.

The pilot should see the lander and a usable ground reference from the
first controllable frame. A flat grey surface obscures both while the HUD
offers Settle, reads 25.0 m pad gap and reports a clear site. Hover burns
fuel throughout. The ship and terrain appear when the terrain tiles take
over. This happened on **4/4 Low** starts at 0.5 render scale and **1/1
Medium** at scale 1. **0/1 High** at scale 1. No persistent loss of the
craft or failure of the flight controls.

In the [Low opening](ariel-before.jpg) and [same hover after terrain
appears](ariel-after.jpg), fuel went from 17,995 to 17,971 kg and the gap
stayed at 25.0 m. The overlay reported a full vehicle, then a change from
`surfaceTerrain false` with 0 terrain draws to `true` with 81 draws and
one handoff. Compare [Medium](ariel-medium.jpg) and [High](ariel-high.jpg).
The time spent waiting on software graphics does not predict hardware timing.

[The initial terrain handoff](../../../../src/planet/ground/view.ts#L267)
leaves the orbital sphere visible until the first complete terrain cut.
[Low and Medium](../../../../src/planet/index.ts#L63) use the
[96-segment sphere](../../../../src/planet/orbital.ts#L66) scaled to
[mean radius](../../../../src/planet/orbital.ts#L103). A CPU raycast using
the real `nearSurfaceStart`, `createCamera` and `orbital` meshes reproduced
the obstruction independently of the browser. At this site the terrain is
165.76 m below mean radius. The eye-to-ship ray hits the compact sphere
at 9.09 m and reaches the ship at 42.90 m. The High mesh has no hit on
that ray. Low on Miranda, Callisto, Charon, Pluto and the Moon had no hit
in front of the ship.

### M08-2 · Misleading · The Great Unknown keeps directing the pilot to an empty survey list

1. Start The Great Unknown on seed 1030. Scan the starting world, collect
   dust and buy Jump drive 1. Keep that drive and use no thrust.
2. Open Maps → Galaxy → Browse stars → Survey targets. Jump to the first
   suggested star. Target the arrival world, scan, collect and let the
   cooldown finish in flight. Repeat from Survey targets.
3. After 19 jumps the ship is at `gen/1/0,0,-13/1` with 20 surveys and
   8,500 kg left. Follow the [next objective](survey-objective.jpg), then
   close and reopen the Atlas.

Expected another usable target or guidance to a populated list. The
[Atlas](survey-atlas.jpg) says “No matches · No new targets in this sample”.
There is no next page. Returning to flight repeats the same objective.
**2/2 campaigns** reproduced it. Seed 1 ran out after 31 jumps at
`gen/1/0,0,-12/0`, with 32 surveys and 2,500 kg left.

I replayed both campaigns with the real star jobs, Atlas selection,
1/60 s flight ticks, progression, jump quotes, debits and event log. Both
earned records passed `verifyFlight` and were imported through the guest
UI. Chromium reproduced the objective and empty list in both. To check
that more surveys were possible, I opened Browse stars → Local stars on
seed 1, filtered for `hyg/16496` (Ran), jumped for 500 kg, scanned and
collected. Reload kept survey 33 and 2,000 kg. The guidance is exhausted
even though the player can still explore.

[The drive milestone](../../../../src/game/guide.ts#L30) always names
Survey targets. [The objective](../../../../src/game/index.ts#L199)
returns to it after sampling and cooldown. [The Atlas](../../../../src/flight/atlasRouteStars.ts#L45)
always starts from the same first 32 candidate entries and exposes one
page. [The search](../../../../src/flight/surveyDestinations.ts#L20)
excludes visited systems, so reopening cannot replenish the list.

## Suspected

None outstanding.

## Preferences

None submitted.

## Coverage and limits

- Fresh homepage launches on seeds 0, 1, 28 and 4294967295. Used the
  prompts to earn a drive, also tried scanner first and the engine and
  shield exchanges. The largest seed survived a reload on a 390 × 844
  emulated touch layout. Desktop checks used 1280 × 800, 1120 × 730 and
  1100 × 740. All six attached screenshots are 1280 × 800.
- Seed 1 reached the first survey target, a binary at `gen/1/0,0,10/0`,
  a 2,412 K primary at `gen/1/0,-12,0/0` and a 7,064 K primary at
  `gen/1/0,0,-11/1`. The level 1, 2 and 3 fares agreed with the balances,
  including fractional fuel at level 3. The binary return mission
  correctly linked the Survey 3 alias with World 1. Filed First light
  and Return signal and recovered both reports after switching slots.
- After 35 actual level-one debits in the module replay, imported the
  500 kg balance, jumped to Sol at the quoted price, arrived with zero,
  confirmed a free tow, used Guided approach and Capture, serviced at
  Meridian to 18,000 kg and departed.
- All 2,001 Unknown starts (0 through 1999 and 4294967295) passed
  insertion, first scan, dust, drive purchase and the 500 kg Sol quote.
  Across the 18 opening Atlas cells on the first 1,500 seeds, all 55,431
  visitable generated arrivals passed insertion and orbit checks,
  including 10,986 binaries. These checks cover the arrival epoch,
  without certifying long coasts or every camera angle.
- Opened Earth, Moon, Mars, Jupiter and Saturn orbits and all 27 listed
  sunlit practice worlds at seed 1. Checked Jupiter and a generated
  World 6 gas giant in a shared Sandbox orbit. Both reported no solid
  surface. Checked mission offers and altitude quotes on the giant.
  Did not land on all 27 worlds or fly a full interplanetary transfer to
  the gas giant.
- Sandbox had four level-three upgrades. First light earned Surveyor and
  the scanner reached 4,600 km after reload. Reset drive and refuel worked
  after a jump. Flew a Sandbox Earth graze in the real simulation and
  imported the earned record. Free repair took the shield from 22.6 to
  24.0 kg and temperature from 1,180 to 300 K without changing fuel.
  The hull was intact. Separate tests cover structural damage.
- In a single guest profile, the Earth, Unknown and Sandbox slots kept
  separate survey totals, equipment, mission records and service access.
  The four targeted Vitest suites for Sandbox, orbit starts, service and
  progression passed 45/45. No native GPU, live accounts or physical
  touch devices were tested.
