# The Great Unknown

**[Play now in your browser →](https://thegreatunknown-production.up.railway.app)**

Start 400 km above Earth. Look around, try the cockpit, then use the
orbit chart to plan a transfer to the Moon. Give each discovery a name,
compare it with Earth and use the survey rewards to improve your ship.
You can also fly a guided return through the atmosphere, land and take
off again.

The game requires WebGPU or WebGL2 with floating point colour targets.
It runs in the browser. Reloading starts a new flight. Display preferences persist
when local storage is available.

## Fly

| Action | Default keys |
| --- | --- |
| Scan target, collect | F, C |
| Switch between chase and cockpit | V |
| Pitch, yaw and roll | W / S, A / D, Q / E |
| Translate sideways, vertically and along the ship | J / L, I / K, U / O |
| Main engine, cut | Space, X |
| Manual attitude, damp rotation | H, Z |
| Hold prograde, retrograde, target | P, R, T |
| Orbit planner, system chart, galaxy atlas | M, N, G |
| Slow or accelerate time | [ and ] |
| Pause, preferences, diagnostics | Escape, comma, backtick |

For a first manoeuvre, open **Orbit**, leave the burn time at 60 seconds
and enter 10 m/s prograde. Choose **Add burn**. Check the projected orbit
and fuel, then choose **Execute next burn**. Give guidance time to turn.
Watch for **Burn complete** and compare the new high point with the old
one. Steering or **Abort** cancels an armed burn. Thrust already delivered
and propellant already used still count.

## Open the Observatory

Choose **Flights → Observatory**. Flight pauses while the telescope is
open. The eight remote models use labelled systems and seeds. Looking
through the telescope costs no fuel and earns no survey credit.

- Start with **Black hole**. Follow the far side of the disc up and
  around the shadow. Compare the two sides, then choose **Dark sky**
  to look for repeated images of the background stars. On High and Ultra,
  the moving disc targets 60 updates per second when the display and GPU
  can keep up. Choose **Pause motion** to study the inner ring.
- Open **Nebula** for hydrogen emission among the stars. Try **Pulsar**
  with **Field lines**, then **Sun** with **Corona**. Motion can be
  paused. The speed in the telescope can differ from flight time.
- Compare the bright ocean and frozen night side of **Eyeball world**.
  Follow the shadow on **Ringed world**. Switch **Rogue planet** from
  its simulated altimeter to **Visible light**, then try **Jupiter →
  Track storm**.

Drag or use the arrow keys to pan. Use **+** and **−** to zoom, **0**
to return to the centre and **H** to hide or restore the controls.
Choose **Capture PNG → Download PNG** for a clean frame at the
telescope's rendering resolution. Press **Escape** to leave the
Observatory. A flight you paused yourself stays paused.

For a picture of your own ship, choose **Flights → Photograph → Capture**
and **Download PNG**. Switch between the cockpit and the chase camera
with **V** before opening the camera. Sound starts only if you choose
**Enable sound**. If the device interrupts playback, use **Resume**.
Flight cues are readable without sound and there is no voice track.

## Make your first discovery

**Start lesson** puts a real burn on the clock. Watch your orbit change,
then compare the new apoapsis with the forecast. The lesson uses fuel.
For the suggested Moon trip, keep a fresh Sol flight with its original
engine and full tank. You can save one campaign and start another mode
from **Flights → New & saved flights**.

1. Choose **Select target → Earth**. Scan, wait for the reading, then
   collect a sample. On a new flight that earns 4 data and 2 resources.
   The target panel gives altitude above the body's reference radius and
   range to its centre. For survey or sampling, check the altitude limit.
2. Open **Flights → Flight journal**. Pick Earth, give it a name and
   compare it with the reference globe. The name belongs to your log.
   Original measurements and discovery time stay with the record.
3. **Flights → Upgrades** lets you compare the price and effect before
   committing. For instance, a first engine upgrade costs 3 data and
   1 resource. You'll have 1 of each left. Upgrading the engine changes
   the timing of the Moon course. Manual planning remains available.
4. Use **Save flight** in **New & saved flights**. A replacement asks
   first. Saves are local to this browser and site. Use **Export** to
   keep a copy before changing devices, site addresses or browser storage.
   **Survey guide** in Flights suggests a next step in either campaign.

## Explore an unknown system

1. Save any flight you want to keep. Under **New & saved flights → New
   flight**, enter seed `42`, select **The Great Unknown** and start.
2. Scan and collect from the ocean world. Buy **Jump drive** in Upgrades.
   Use **G → Browse stars → Survey targets**. The first suggestion on
   this seed is `gen/1/0,10,0/0`. Review the fare. Cancel once to check
   the tank, then review again and choose **Confirm jump**.
3. The drive spends 500 kg to put you into an assisted orbit. It needs
   60 seconds of unpaused play to cool. The first planet is rocky.
   Select it, scan and collect. The journal assigns a unique name when a
   generated label repeats. Rename the discovery, save, then load it
   and check for 17,500 kg of fuel, 6 data and 3 resources.

For experiments, **Sandbox** starts with all upgrades. Under **Flights →
New & saved flights → Service**, choose a free service such as **Refuel**.
Review the change and confirm it. The drive still charges fuel on every jump.

## Visit a binary star

1. Open **Flights → New & saved flights → New flight**. Enter seed
   `0`, choose **Sandbox** and start. This mode gives you a fully upgraded
   jump drive. You still spend propellant and time.
2. Press **G** or choose **Open map → Galaxy**. Filter the local list
   for **Ran** and open **Star details**. On a phone use **Filter list**
   first. The HYG entry describes the real star. Its planets are simulated.
3. Use **Back to atlas → Galaxy → Explore regions** to see six samples
   across the Milky Way. Zoom in or drag the chart. The spiral arms are
   a map of starlight. Pick a labelled point or list entry to visit a star.
4. Choose **Browse stars → Binary stars**. The first selected system
   should be `gen/1/0,10,0/1`. Open **Star details** and play or scrub the
   orbit of the pair. Flight stays paused during the preview.
5. Go back. Choose **Review jump**, check the fuel cost, then
   **Confirm jump**. The drive places you in an assisted orbit. Each jump at this
   level costs about 166.67 kg. Cooldown takes 20 seconds of unpaused
   play, even at high warp.
6. Press **N** for the system chart. Search for `gen/1/0,10,0/1/binary/b`
   to see the companion. **Inner** takes you back to the planetary orbits.
   Both stars move around their common centre. The primary lights the
   planets in this wide pair. A companion may lie beyond the one-year
   forecast for an unbound stellar trajectory. Expect a long journey
   even at high warp.
7. To return, open the atlas, choose **Browse stars → Visits** and
   select **Sol**. You can also look up the exact star ID `sun`.
   Coast at 1× with the drive ready, then review and confirm the fare.

## Return to Earth

On a fresh flight, open **Flights → Earth Return** in the first minute.
Leave time at 1×, with no burn queued. If you have already travelled too
far, **Fresh orbit → Start fresh** replaces the current flight. Save any
campaign progress you want to keep first.

1. Choose **Prepare return**. Your ship waits in orbit while the game checks
   the route and loads the surface. You can cancel here. **Transfer** takes
   your ship, clock and remaining fuel into a one-way guided flight.
2. Choose **Begin return**, then **Brake** and **Approach** as the prompts
   appear. Watch pressure and shield temperature on the way down. Fast
   assist advances several physics steps per picture. Switch to real time
   for a slower look. Use **Pause** or Escape to stop.
3. Choose **Descend**, **Lower**, then **Land**. Let the gear settle.
   **View** cycles the exterior cameras and the pilot's seat. Open **Sunset**
   to watch the light change at the landing site. This is a preview with
   its own clock. **Back to ship** restores the same landing.
4. Choose **Depart** to lift off. **Ascend** burns fuel for a second, then
   offers **Hover** to climb until the pads clear the ground by 20 m.
   **Coast** instead cuts thrust and ends the flight after a second.
   The guided flight ends here. Use **Close**, then **Restart** or
   **Return to menu** for another flight.

## Reach the Moon

Start a fresh **Sol Campaign** with the stock engine. You can scan Earth
and collect dust before leaving. Skip the practice burn for this trip.

1. Select **Moon** as the target, then open **Orbit**. Once the forecast is
   ready, open **Moon course → Fill draft**. Check the values, choose
   **Add burn** and wait for the new forecast. Filling a draft never fires
   the engine.
2. **Return to flight** and speed up time. When the alert drops you back
   to 1×, reopen Orbit promptly, within about ten seconds, and choose
   **Execute next burn**. Leave the controls alone through the burn.
3. After departure repeat the process for **Correct approach**. Coast
   past the approach alert until Moon becomes primary. Repeat for
   **Brake at Moon**, then **Lower periapsis**. The last burn targets
   about 300 km above the reference surface. Watch the minimum altitude
   on the next pass.
4. Scan within 1,000 km and collect within 500 km. In the stock course
   you should have about 2,200 kg left and remain in lunar orbit. Save
   before trying a different course.

A missed opportunity, changed starting orbit or different engine may
leave no suggested burn. Restore a suitable save, start again or plan
your own transfer.

### Enter the burns by hand

Select Moon and open **Orbit**. The planner pauses flight. Read T₀ under
**Flight model and units**. Subtract the full current T₀, including its
fractional seconds, from the desired epoch. Enter the difference in
**T+ (s)**. Plan one burn at a time.

| Burn | Epoch in seconds since J2000 TDB | Prograde (m/s) | Normal (m/s) | Radial (m/s) |
| --- | ---: | ---: | ---: | ---: |
| Depart Earth | 21,079,830 | 3,128 | 0 | 0 |
| Correct the approach | 21,133,820 | −223 | 721 | 85 |
| Brake at the Moon | Closest approach, rounded to a minute | −600 | 0 | 0 |

1. Add the burn and check the forecast. Leave the planner and increase
   time warp. When warp drops before ignition, press M promptly and
   choose **Execute next burn**. Aim to reopen the chart within ten
   seconds of the drop. The ship needs time to align.
2. Wait for completion, then plan the second burn. After it completes,
   coast toward the Moon. The approach warning slows the clock. Advance
   again until the Moon is the primary.
3. Read the new **Closest** delay and convert it to seconds. Add that
   delay to T₀ and round the sum to the nearest 60 seconds to get the
   braking epoch. Use the same add, coast and execute sequence.
4. Look for a finite apoapsis and a periapsis above the lunar surface.
   Coast for another orbit to check the result.

This route is sensitive to starting conditions. The forecast uses
ideal impulses, while the engine burns over time. A missed or partial
burn calls for a new trajectory. The diagram unfolds orbital planes and
shows distances from each primary. At high warp the game may use a
two-body approximation. Surface contact ends this flight.

## Check this device

To try a flight without touching your saved games, open `/?selftest`
on the same site. Choose your actual device and browser, keep the tab
in front and use **Manual flight**. Steering, scanning, the cockpit
and the map work here. Start a normal game to travel or keep a discovery.

The optional measurements use the real flight scene. High and Terrain
use a 2560 × 1440 drawing buffer. The terrain test moves the camera
toward the Moon and back. It doesn't land your ship. If a browser
can't measure a stage, the report says so. You can stop at any point,
including if your device feels hot.

Results stay in the tab until you choose **Download JSON** or
**Download packet**. There is no automatic upload. To compare runs,
open **Check or combine saved reports** on the same build. See the
[device checklist](tasks/w10/MEASUREMENTS.md) for the full procedure.

## Project information

See [build status](PROGRESS.md), [credits](CREDITS.md) and the
[engineering plan](PLAN.md). The [Boat guide](ops/BOAT.md) covers the
isolated development environment.

## License

Original project code is licensed under the [MIT License](LICENSE). Third-party
dependencies, planetary imagery, and stellar catalogue data (including HYG 4.4
under CC BY-SA 4.0) remain under their respective licenses and terms as
documented in [CREDITS.md](CREDITS.md).
