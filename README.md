# The Great Unknown

Start 400 km above Earth. Look around, try the cockpit, then use the
orbit chart to plan a transfer to the Moon. You can also fly a guided
return through the atmosphere, land and take off again. The game
requires WebGPU or WebGL2 with floating point colour targets. It runs in
the browser. Reloading starts a new flight. Display preferences persist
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
| Orbit planner, system chart | M, N |
| Slow or accelerate time | [ and ] |
| Pause, preferences, diagnostics | Escape, comma, backtick |

For a first manoeuvre, open **Orbit**, leave the burn time at 60 seconds
and enter 10 m/s prograde. Choose **Add burn**. Check the projected orbit
and fuel, then choose **Execute next burn**. Give guidance time to turn.
Watch for **Burn complete** and compare the new high point with the old
one. Steering or **Abort** cancels an armed burn. Thrust already delivered
and propellant already used still count.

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

Start a fresh flight. Select Moon and open **Orbit**. The planner pauses
flight. Read T₀ under **Flight model and units**. For each burn subtract
the whole seconds of the current T₀ from the desired epoch and enter the
difference in **T+ (s)**. Plan one burn at a time.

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

See [build status](PROGRESS.md), [credits](CREDITS.md) and the
[engineering plan](PLAN.md). The [Boat guide](ops/BOAT.md) covers the
isolated development environment. For optional device measurements open
`?selftest` on the hosted site. Exporting saves results locally.

## License

Original project code is licensed under the [MIT License](LICENSE). Third-party
dependencies, planetary imagery, and stellar catalogue data (including HYG 4.4
under CC BY-SA 4.0) remain under their respective licenses and terms as
documented in [CREDITS.md](CREDITS.md).
