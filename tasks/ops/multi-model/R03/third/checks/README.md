# V03 replay notes for e05cb7c4

Use a disposable Boat checkout with the repository dependencies. The helpers are review probes kept as text. They expect the candidate at `/home/user/tgu`, an unpacked `fe3a449a` at `/home/user/prior` with the same dependencies, public assets and tools, and an output directory `/home/user/recheck`. The comparison is against the preceding source, with this candidate's new tests. No server or game state is needed on the Pi.

## Starting points

- Use `tests/e2e/resumeGuest.ts` with one of the JSON records in the parent directory. The records are raw snapshots for the test fixture. The local player import UI takes a different envelope.
- `41-p1-manual-0-pads.json` and `42-p1-manual-0-pads.json` came from the shared 25 m approaches with both samples taken. The phone run uses the repository clock and low-detail setting, then the visible buttons and slider.
- The Stormwatch records combine the G16 flight geometry, ship and earnings with a staged prior visit, landing and two samples. Both ordinary departure and berth records passed the game's flight verification. The tug, transfer and filing use the real modules. The station’s ordinary release and the choice to take the lift are separate starts.
- `split238p2-0-sb-orbit.json` stages an earlier order by accepting via the tracker. The current offer list hides it. The other split records are immediately before the first Service stop and after the first refill on ascent. The simulations do not skip fuel consumption or teleport between the two sites. The manual flight helper passes the continuing ship, time and mission record between the stepper and journey fixtures.
- For the older out-of-range return put the earlier `v03-world2-after.json` in `/home/user/recheck/repro`.

## Running the probes

Copy these text files into a scratch `v03` directory in the Boat checkout, removing the final `.txt` extension. The files already ending in `.test.ts` run directly. For the following fragments, prefix the flight fixture as shown. This uses shell commands on Boat.

```sh
mkdir -p ~/recheck
for name in side pad storm2 split3 guidelive coast literal flight far
do
  cat v03/common "v03/$name.ts" > "v03/$name.test.ts"
done
pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/study.test.ts
FLY=41:p1:manual:0:290 pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/pad.test.ts
FLY=42:p1:side:0:.5,52:p6:side:0:.5,41:p1:side:0:.5,28:p5:side:0:.5 pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/side.test.ts
LEG=37:p1:0:3:paid:100 pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/literal.test.ts
EXTRA=1 LEG=238:p2:0:3:sb:0,41:p1:0:3:sb:0 pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/split3.test.ts
pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/storm2.test.ts
```

Read the printed outcomes. A completed probe may report a crash, refusal or invalid orbit. `study` generates the inventory for the flight scripts. World numbers in the CSV are one-based and `p1` in a run means World 2. The independent descent and ascent estimates use a planar spinning equator and a finite burn with a cubic height profile. Scene generation and offer labels use the real modules. The estimate does not call the game's route predictor. The later flight checks use the actual pilot, thrust consumption, steering and orbital integrator. They target a direction each tick that would be difficult to hold by hand.

- `ANGLE=10` repeats the horizontal runs 10° nose up. `DELAY=10` on the pad probe gives an extra 10 m/s before cutting. `coast` accepts `FLY=2:p1:normal:0:1` and follows the live cues through a full period.
- The split run cuts for a predicted apoapsis about 2.4 km clear of the envelope. Use `guidelive` with the same arguments to follow the live cue, or add `BOARD=1` to use the pre-launch speed. `EXTRA=1` allows another stop partway through the forward burn. All service calls use the game's service exchange. The CSV gives fuel just before each stop. Its last two fields come from a separate full-fuel shared hover. An empty last cell means the flight cleared the service altitude or the hover was outside that set.
- The phone probe `exact41.spec.ts` needs the 41 pad record under `~/recheck`. `pw.ts` used a separate `~/show` directory with the package file and links to the built dist and node_modules for a second Playwright preview. Run `pnpm exec playwright test --config v03/pw.ts exact41.spec.ts`.
- `observations.txt` and `replays.txt` contain selected console output. In the Sol grid the pad entries are for 110, 500, 900, 1,500, 3,000, 6,000, 12,000 and 18,000 kg. Each letter is the first letter of the returned route and an exclamation mark indicates a tight route.
