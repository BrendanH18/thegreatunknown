# R08 review · V08, Claude Opus 5.6

**Verdict: approve.** M08.1 is **fixed**. I found no must-fix problem and
one minor gap in the tests.

I reviewed `1fe2788a` against `1562569e` on Boat `bx_mk79tgyz`. The `src`,
`shaders` and `tests` trees there matched the commit. All browser work used
software WebGL2 in Playwright Chromium and WebKit.

## The original case

`/play?seed=1&body=ariel&lat=15&lon=-102`, the direct link to the reported
site, in chase view on Low, Medium and High. I did not repeat the menu clicks. The ship and ground are visible
from the first recorded frame until the detailed terrain takes over.

I hooked the production bundle to log the globe's radius and visibility, the
terrain state and the eye height on every rendered frame, and saved the
frames around each change. In the frame where the terrain first appears,
81 terrain tiles are already drawn and the globe is hidden. The globe returns to
full radius one frame later, while hidden. No recorded Ariel frame showed the full
globe without terrain, or neither of them.
[Four consecutive frames](review-ariel-handoff.jpg) show the handoff with the
terrain worker delayed by 7 s.

## Finding

### V08.1 · Minor · The tests do not protect the wait for terrain tiles

- **Steps:** in `src/render/viewport.ts:729`, change `!visit?.terrain` to
  `!visit`. Run `vitest run src/render src/planet`.
- **Expected:** a failure. That edit restores the full globe as soon as the
  terrain view starts, before any tile is ready. In my Ariel runs that wait lasted
  roughly 7–15 s on software graphics, so the player would see M08.1 again.
- **Actual:** all 369 tests pass.
- **Frequency:** 1 of 1. The result does not depend on timing.
- **Source:** `src/render/viewport.test.ts:47`. The eight new cases supply no
  terrain pass, so `visit` never exists in them.
- **Suggestion:** add one case with a started visit whose tiles are still
  pending, and check the same sight line. The shipped code is correct, so
  this need not hold up the merge.

## What I tried to break

| Area | Result |
| --- | --- |
| Handoff on Ariel: normal at three quality levels, module delayed 9 s, worker delayed 7 s, module failing twice then loading, worker failing for good | Ship and ground visible in every recorded frame |
| Paused through the handoff | Correct frozen picture |
| Chase and cockpit, before and after terrain | Correct |
| Low → High → Low in flight | Terrain stays up, globe stays hidden |
| Lost WebGL context | The game shows its Restart flight screen. It does not recover in place |
| Settle, land and walk on Ariel with terrain blocked | [Ground, shadow and sample agree](review-walk.jpg), and the eye stays above the globe |
| Phone, 390 × 844 | Correct |
| Deep sites on Mars (−2.5 km), Venus (−4.2 km), the Moon (−2.7 km), Titan and Pluto | [Clean handoffs](review-basins.jpg), left before and right after |
| High sites on Mars (+2.9 km) and Venus (+3.3 km) | Globe keeps its full radius, as before |
| Tethys at 0°, 90° E, where a globe vertex touches the ground, terrain blocked | No z-fighting |
| Full-throttle climb from Deimos until Mars became the primary | No gap or error |

The atmosphere shell and rings keep their size. Only the opaque sphere
changes. Earth, gas giants and the Observatory's fixed views never shrink. The
only other reader of the displayed radius is the globe's own
shader and its `altitude` stat, which still measures from the mean radius.

The new branch creates no objects. It is a few comparisons per visible globe
and rescales the sphere only when the radius changes.

## Seen, not findings

- If terrain has still not loaded during a descent from orbit, the globe
  shrinks in one step on entering the relief envelope (16 km up on Mars).
  Over the deepest of 4,000 sampled points on each of eight worlds, a
  numerical descent moved the horizon by 0.25–0.67°, up to about 10 pixels
  at 800 pixels high. It happens once, and the old globe would have hidden
  the ground at the bottom of the same descent.
- The coarse ground differs in colour from the detailed terrain, most
  visibly on Mars and Venus. It is an acceptable stand-in and agrees with
  the pad gap and shadow.
- Venus shows a thin dark line at the coarse horizon. The build before the
  repair draws the same line.

## Checks

- **New cases on the old source:** all 8 fail, the other 11 in the file pass.
  They test the line of sight from the real camera to the ship and a closed
  floor below, which is the player's problem.
- **Unit tests on the repair:** 385 passed in 51 files across rendering,
  planets, arrival and landing starts.
- **The four requested specs:** WebKit 48 passed, 13 skipped by the suites.
  Chromium passed all 61 cases, two of them on a rerun.
- **`observatory-link`, `spot-links`, `flight-options`, `photograph`,
  `field-flight`, `orbit-colour`, `landing-holds`:** WebKit 30 of 30.
  Chromium passed all 30, one of them on a rerun.
- **The three Chromium reruns:** `flight-resume:1297`, `mode-start:341` and
  `field-flight:10` failed while I had overloaded the sandbox (load 8–17 on
  four cores). Each passed when run alone. The errors were a missed 5 s wait,
  an extra autosave revision and a test timeout, none about the view.

## Not covered

- Native WebGPU and real devices. Software WebGPU lost its device at startup
  on both the old and the repaired build.
- Eviction by the memory limit, port cameras, a crash, warp near the ground,
  a hop between sites and generated worlds were not captured frame by frame.
  From the source, dropping the terrain also drops its globe, and the
  replacement is sized by the same rule.
- The switch back from terrain to globe at 1.6 radii was read, not flown.
  Deimos hands over to Mars before that height.
- Resuming a landed save is covered by the specs and the builder's captures.
- I did not repeat the builder's timing measurements.
