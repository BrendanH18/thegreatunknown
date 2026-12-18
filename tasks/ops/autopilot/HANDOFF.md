# Autopilot · handoff

## State

AP-R1 approved the first candidate, and a council of three models then
reviewed it in 13 rounds. Their findings are fixed or listed below, see the
[review log](../../../reviews/LOG.md). It is based on main `0f23f8e1`. Every
command ran on Boat, apart from one supervised GPU profile on RunPod
(G011, below). No package changes.

## Where things are

- Contracts: src/core/contracts/autopilot.ts. Programs: src/autopilot.
- Flight computer: src/flight/autopilot.ts, wired through ticks.ts,
  planning.ts (`fly`, `clear`), actions.ts and play.ts.
- Dialog: src/ui/autopilot.ts and autopilotPrograms.ts. Status box:
  src/ui/guidance.ts. HUD and Maps entries: index.ts, glass.ts, menus.ts.
- Planning maths: src/physics/kepler.ts, lambert.ts, vectors.ts and
  src/autopilot/finiteBurn.ts.
- Real-flight journeys: tests/autopilot. Browser: tests/e2e/autopilot*.

## Remaining risks

- Burns run at 1×. After a coast each burn spends 90 s turning and settling
  first (55 s for the local programs and the burn plan). A burn that is
  already near is handed over at once, up to twice as early. That is most
  of the real time in short programs. Warping that wait needs a different attitude model.
- A descent and hover is flown at 1× throughout: 4 minutes at the Moon,
  7 at Tethys. Steering legs need real time for the attitude loop.
- A hover left alone spends the tank down to what the climb back needs. With a
  full tank that is about 25 minutes at the Moon, at 1×. The quote says how long.
- Planning slices aim at 2 ms in flight but can overrun. On an idle Boat
  sandbox the worst was 4 to 8 ms the first time a program plans and about
  3 ms after that. With three test runs on the same four cores one took 15 ms.
  Four flights started together on a cold sandbox reached 128 to 223 ms once.
  Flown alone, three times each, they stayed at 8 to 9 ms.
  Yielding four times as often did not shorten them. A slow phone will take
  longer. That is a dropped frame in the paused dialog or at a 1× leg
  boundary, not a hang.
- The dialog pauses the flight and plans for 8 ms a frame. On a Boat sandbox
  the Moon quote takes 56 frames (0.9 s at 60 Hz), Venus 25 and Mars 19.
- Circularize at apoapsis and Change altitude burn at once on a path that
  comes down before its next apoapsis. Too low for that, they still refuse.
  A ship already in the air is refused by every program.
- Near tidal moons such as Dione, with warp capped at 100× or below, the
  parent's tide moves the orbit as much as a small altitude change. The
  program stops with "Orbit keeps shifting · trims stopped", in a safe orbit.
  It may have spent more than its quote: 29 for 15 m/s in the worst case
  measured, from 75 to 20 km at Tethys. Once the tide has taken three
  quarters of the height of a low point above the highest ground, the program
  plans again and may hand back early with a warning. So does a wait for a
  departure there: from 20 km at Tethys to Dione at 100× it stops within the
  hour with "Raise the orbit first".
- Departure windows trade waiting against Δv within 2%. A few seconds of
  difference can move the Moon window by most of a day.
- Quoted orbits say "about". A moon hop usually ends within 17 km of its quote.
  The worst measured was 45 km (419 for 374 km) between a generated moon and
  its planet. The message at the end gives the true orbit. Arrival times can
  be early as well: 3 hours on a resumed 5 day flight, 31 hours on 324 days.
- A ship that drifts beside a planet is pulled in sooner than the paper path
  shows. Its quote says "in up to 53 days" where the flight took 34, and
  sets 140 m/s aside instead of 50.
- Leaving a moon, Fly to its planet is quoted from 1.25 of the moon's spheres
  out, with both pulls counted up to there. A path that meets the moon again
  on the way down can spend up to 152 m/s more on its approach. With all the
  fuel in use the quote gives the far side as a range for that. An escape that barely leaves the sphere is
  refused, because the moon pulls the ship back. Fly to that moon then quotes
  the fall back. From an orbit beside the moon just left it may quote a
  departure weeks away, and the moon can come by first. One such flight took
  15 days of a quoted 88, within its Δv. The check counts that pull
  for longer than a flight at 1,000× feels it, so a few paths that would just
  get away there are refused too.
- A large moon can also come by on the way in to its planet. Arriving at
  Earth past the Moon ended at 167 km for a quoted 382 km, 3% over the Δv.
  A slow way down to Jupiter from Ganymede that met Callisto paid 461 m/s more
  for its approach. It ended at 4,474 × 666,356 km for a quoted 4,184 ×
  599,172–632,295 km, with nothing over its Δv.
- With warp held at 100× for the weeks of a slow way down from the Moon, the
  Moon keeps bending the path. A full tank still ends within 22 km of its
  quote. A nearly empty one does not. In six such flights with 600 m/s
  aboard it ended in another high orbit, once 40 m/s over its quote, or had
  handed back or not arrived yet. At the usual warp those end as quoted.
- Earth to Mars or Venus uses all the stock fuel. The capture then ends
  in an ellipse, and the summary says "uses all fuel".
- On portrait phones up to 470 px wide the status box takes the warp row,
  so the warp buttons hide while it shows. Landscape phones and wider
  screens keep them while the autopilot coasts or plans.
- The chart draws the computer's own burn as a node while it flies, named
  "Autopilot burn". Any edit hands the ship back. The burn only joins the
  pilot's plan if the pilot changed it.
- From an orbit near the Moon's own, the only clear window can be months
  away. From 400,000 km it is 280 days. Warp makes that minutes. Close to the
  Moon's orbit it comes by before any departure for a planet, and the quote
  says to change the orbit first. The same holds at other moons.
- A descent with only a few m/s more than its quote can turn back before it
  brakes when warp is capped at 100× or below near a tidal moon. The tide
  then costs more on the way down than the tank has left over.
- Fly the burn plan flies each burn at its real length and follows the arcs
  between them as conics about the current primary. Once an arc climbs to
  the lowest moon or leaves the sphere it cannot tell whether it comes down.
  The quote then says that the path is not checked.
  The program looks again before each leg, around each new primary and on
  falling back below the lowest moon. A path that turns out to end badly
  hands back there instead of warping on.
- The orbit chart still draws the pilot's burns as impulses. After a burn of
  several minutes its line can differ from the path that the plan checks.
- Every program judges a waiting orbit by the highest ground on the body,
  not by the ground under its track. Some passes it refuses would clear.
- The HUD covers at most 15% of every screen measured, with the lesson on
  offer. For four seconds after Engage its message takes 667×375 and
  568×320 to about 15.6%.
- No Apple or phone evidence, and none for WebGPU on real hardware. One
  NVIDIA profile used WebGL2. Everything else is software rendering.
- About 64 kB of minified code (25 kB gzip) joins the boot chunk.

## GPU profile, G011

December 18, 08:39 to 08:42 UTC. RTX 4090, driver 595.112.07, Chrome 160,
WebGL2, 2560×1440, High. Revision 5cd0e260 is the council's round 6 code
plus the profiler. An Opus 5.5 review approved the job before launch. It
flew Change altitude from the opening orbit through its first burn, then
engaged Fly to Moon and coasted at 100,000×. The timer covered 3,687 of
3,689 frames. A separate checker recomputed these figures from the raw rows.

| Stage | Frames | Median | p95 | Over 20 ms | GPU p95 |
| --- | --- | --- | --- | --- | --- |
| No autopilot | 239 | 16.7 ms | 33.3 ms | 46% | 0.3 ms |
| Aligning | 2,476 | 16.7 ms | 33.3 ms | 33% | 6.1 ms |
| Burning | 574 | 16.7 ms | 50.0 ms | 45% | 10.4 ms |
| Coasting | 59 | 33.3 ms | 50.0 ms | 64% | 15.0 ms |
| 100,000× | 179 | 16.7 ms | 50.0 ms | 41% | 31.7 ms |

The median holds 60 Hz except in the short coast. Frames also missed a
refresh before the autopilot was engaged, so it is not the only cause. The profile does
not say what is. The longest planning slice was 2.7 ms. The altitude quote
took 0.45 s and the Moon quote 3.7 s, before the dialog planned for longer
each frame. The 100,000× stage is a wait in low
Earth orbit for the window, not a flight between Earth and Moon.

The Pod's deletion was verified at 08:42:09 UTC. Two matching bills settled
the run at $0.033.
