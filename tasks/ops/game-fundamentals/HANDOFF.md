# Game fundamentals review · 27 December 2026 UTC

**All six fixes approved by Claude Opus 5.6 High on `4772edca`.**
See the [final verification](#final-verification) for the independent
recheck, browser coverage and remaining storage limits.

See the [implementation and verification](#implementation-and-verification)
for the follow-up and the [assignment card](../game-fundamentals.md) for the
Boat leases.

**Original verdict on `925069d1` — changes requested.** The highest priority is keeping a usable
flight after a mistake. On one Moon approach, a mission hid the impact
warning, the only local save advanced past the point where braking worked,
and the crash screen described that save as a Moon orbit.

## Review scope

We reviewed the whole game at `925069d1085b06e479e1281432daefcc3b16523c`.
The findings apply to this build. We did not isolate which earlier change
introduced each behaviour.

| Assignment | Boat sandbox | Work |
| --- | --- | --- |
| FA-Opus · Claude Opus 5.6 High | `bx_4chfnq5h` | Independent review of progression, travel, mission feasibility and recovery. Flight simulation and archive probes. |
| FA-Lead · Codex GPT-6.3 Astra | `bx_ya47nz89` | Independent review of controls, in-flight warnings and persistence. Replayed the Opus probes, then tested game controls, stored records and alternative routes. |

The production bundle built. All 438 existing tests selected from 28 files
passed. They covered flight controls, guidance, entry, landings, ports,
missions, survey progression and archive handling. The cases below are
additional checks. Browser runs used disposable guest profiles and software
graphics on Boat. No live pilot accounts, production data or native hardware
were involved.

## 1. High · Load save can repeat an unavoidable crash

The [flight guide on saves and recovery](../../../README.md#flight-guides) promises a safe
position during an unsafe approach. [Flight validation](../../../src/flight/journeyOrbit.ts)
checks the ship's present location. [Autosave](../../../src/flight/flightProgress.ts)
can therefore replace the only slot even when the trajectory intersects the
ground. [Save descriptions](../../../src/game/saveDetails.ts) label every
undocked airborne ship as being in orbit.

**Reproduction.** Start with a verified Sol flight over the Moon at 190 km,
descending at 1,750 m/s with 60 m/s transverse speed, 5,900 kg of fuel and
the nose pointed outwards. An immediate full burn in the simulation reversed
the descent at 119 km. In Chromium, coast at 10× and pause around 50 km.
Resume, allow impact, choose **Load save** and immediately apply full thrust.

| Stored state | Height | Speed | Fuel | Previous local copy |
| --- | ---: | ---: | ---: | --- |
| Initial recovery, revision 1 | 190 km | 1,751 m/s | 5,900 kg | None |
| Pause, revision 3 | 48.9 km | 1,862 m/s | 5,900 kg | None |
| After the failed braking attempt, revision 11 | 20.1 km | 1,542 m/s | 5,001 kg | None |

Both attempts ended in impact. A separate simulation started from the stock
400 km Earth orbit, scanned Earth, collected dust and bought a jump drive.
Repeated full retrograde thrust exhausted the tank. At 339 km the game
accepted and verified an “Earth orbit” save while its trajectory check
predicted impact. The drive needed 500 kg. Reloading ended with “Water or
shoreline”.

**The same cutoff also rejects safe flight.** At 1×, a circular Moon flight
at 15 km stayed above 14,950 m for a whole revolution. The terrain bound was
13,899.2 m. All 110 snapshot attempts failed, although the status check
reported no problem. At 17 km all 110 succeeded. A 1,000× replay gave 0 of
99 and 99 of 99 respectively. The fixed 16 km rule explains the difference.

**Fix and acceptance check.** Keep the latest trajectory and a separately
recoverable stable orbit, berth or supported landing. Use the existing
[trajectory warning](../../../src/autopilot/flightPlan.ts) and actual
terrain and atmosphere limits when advancing the stable copy. Keep a
deliberate approach resumable. Distinguish an approach from an orbit in the
load menu. Repeat both altitude tests and require a recoverable checkpoint
after repeated impacts.

## 2. High · Two saved retries can erase the original guest flight

**Reproduction.** In Chromium, land at the Moon site with seed 1, latitude
15°, longitude 112°. Close the landing controls, scan and collect, then
resume the saved landing. Launch, climb more than six metres and cut thrust.
On the crash screen choose **Try again**, settle the fresh ship, wait for
the save to finish and repeat the crash and retry. Wait for the second
landing to commit before reading the backup.

| Guest Sandbox record | Current surveys | Previous surveys |
| --- | ---: | ---: |
| Original landing, revision 3 | 1 | No backup |
| First retry landed, revision 4 | 0 | 1 |
| Second retry landed, revision 5 | 0 | 0 |

There was no interruption record or separate preserved copy. The first
probe read the backup before revision 5 committed. Waiting for the revision
change exposed the loss. An independent Sol archive test reproduced the
same rotation after two burns on fresh attempts.

The **Try again** button on the [crash screen](../../../src/ui/flightMenu.ts) starts a
[new flight](../../../src/flight/journey.ts) with an empty journal. The
[archive](../../../src/game/archive.ts) keeps one displaced flight, as
documented. The surprise is that a second throwaway attempt can evict the
original without the warning used for **New flight**. Pressing the button
alone does not overwrite a save.

**Fix and acceptance check.** Offer recovery first. Identify a fresh start
explicitly and protect the pre-retry flight across consecutive attempts
until the player chooses to replace it. Verify that the original journal
and upgrades remain restorable after two committed retries.

## 3. High · An unarmed burn can block unrelated progress

**Reproduction.** In a fresh Sol flight, add a 6,117 m/s prograde burn
86,400 seconds ahead. Leave it unarmed and return to flight. After the
first save, hold Space briefly so the remaining budget drops below the
plan. Scan Earth, collect dust, target the Moon, wait five seconds, pause
and reload.

Chromium and WebKit both returned to Earth with zero surveys and the
original 18,000 kg of fuel. The flight menu showed “Autosave waiting for
safe flight” and “Plan exceeds remaining Δv”. The flying HUD gave no save
warning. Clearing only the plan before reloading preserved the survey,
Moon target and reduced fuel in both engines.

[Planning](../../../src/flight/planning.ts) checks all draft burns against
the current fuel budget. [Snapshot creation](../../../src/flight/journeyRecord.ts)
applies that check to every save, including the tab-close recovery path.

**Fix and acceptance check.** Preserve the ship and journal independently of
an infeasible draft. Flag or set aside the draft and continue to refuse its
execution. Test a normal reload and an interrupted tab with the draft left
in place.

## 4. High · Accepting a mission can hide the impact warning

**Reproduction.** Load the same verified 190 km Moon approach twice in
Chromium. With no assignment the HUD says “Impact risk · Check periapsis”.
With **First light** active the HUD says “Scan this world”. The journal
still contained the impact warning in both runs.

The [HUD](../../../src/ui/index.ts) gives the assignment priority over
the [flight objective](../../../src/game/guide.ts), which also carries
hazard warnings. This removes the prompt to brake while braking can still
work.

**Fix and acceptance check.** Give hazards an independent place in the
HUD or priority over routine instructions. Require the same warning with
and without a mission. Restore the mission step when the hazard clears.

## 5. High · Two first purchases can leave no guided way to progress

**Reproduction.** Start The Great Unknown with the recommended seed 42.
Scan the starting world and collect dust. The one-time payout is 4 data
and 2 resources. Jump drive 1 costs 2 data and 1 resource. Buying the main
engine first leaves 1 data and 1 resource. Buying the shield first leaves
3 data and no resources. The [purchase review](../../../src/ui/upgrades.ts)
states the shortfall and that each body pays once. The new objective directs
the player to scan another world.

The [generator](../../../src/universe/formation.ts) gives the home world
no moon. For seed 42, the game quoted the following direct transfers
4.5 seconds into the flight. All figures are m/s.

| First purchase | Available after margins | World 2 | World 6 |
| --- | ---: | ---: | ---: |
| Main engine | 6,246 | 10,480 | 19,290 |
| Heat shield | 6,042 | 10,470 | 19,270 |

Chromium also refused all four routes through the normal Autopilot menu.
With the later departure time, the shield-first quote for World 2 was
10,480 m/s. The other three displayed costs matched.

We ran the actual home survey and purchase on seeds 0–49, then requested
all 182 direct transfer quotes for each choice. No route was offered on
39 of 50 starts with the engine or 42 of 50 with the shield. These are
opening quotes. Later departure windows and unconventional manual paths
remain possible. A scanner-first purchase still allowed buying the drive.
Buying the drive first permitted a 500 kg jump.

**Fix and acceptance check.** Preserve the [freedom to spend](../../w7/m6-release.md).
Make the first purchase reversible while still at home, or guarantee a
reachable second source of earnings. Verify a funded route to the drive
after every offered first purchase, beginning with seed 42.

## 6. Medium · Saturn’s First light directs pilots deep into the atmosphere

The [board](../../../src/game/missionOffers.ts) offers the survey. Its
[dust step](../../../src/game/missionBrief.ts) requires 500 km or less.
Saturn’s [atmosphere](../../../src/universe/data/profiles.ts) reaches
720 km and the flight computer’s lowest circular orbit is 740 km.

**Reproduction.** Start from a prograde equatorial 740 km orbit. Accept the
mission, scan Saturn, try Collect, then make a retrograde burn and coast.
The scan counted. Collect refused and directed the pilot closer. The table
shows the height at hull loss from heating, rounded to the nearest km.

| Ship | 4 s burn | 12 s burn | 45 s burn |
| --- | ---: | ---: | ---: |
| Stock Sol | 706 | 694 | 661 |
| Fully upgraded Sandbox | 699 | 681 | 637 |

Every allowed collection height is inside the atmosphere. All six trials
ended before collection. Other manual trajectories were not ruled out.

**Fix and acceptance check.** Require a viable collection band above the air
when offering a routine orbital survey. Use one range rule for the mission,
HUD, collection action and destination suggestions. Cover existing accepted
missions as well as newly generated offers.

## Follow-up order

Protect recovery copies and keep valid progress writable first. Make impact
warnings visible during missions, then check economic and physical feasibility
at the point where the game offers a choice. Retest signed-in history and
cross-device recovery separately when the save policy changes.

## Implementation and verification

1. The current slot can follow an approach. The last clear orbit, supported
   landing or berth stays available on this device. A descent with no prior
   orbit retains its first available pose. The menu identifies approaches
   and offers a [second choice](evidence/checkpoint.png) only when there
   are two distinct positions. In a replay
   with a stable orbit, we loaded the late descent after impact, crashed
   again and recovered the Moon orbit and active mission. Starting with
   only the original 190 km descent, we recovered the earlier position
   and braked at full thrust. The minimum heights were 118.9 km on
   Chromium and 119.5 km on WebKit. All 418 low-orbit checkpoints at 15
   and 17 km passed across 1× and 1,000×.
   A follow-up on `afa84fd5` found that manual repair of a damaged slot
   lost the launch pose and reported an orbit. The repair now preserves
   that pose and reports **Moon approach** before and after reopening.
   A file preview says **In flight near Moon** until verification. The
   regression failed before the repair and passed on Chromium and WebKit.
2. The crash screen explains the fresh ship and journal. Two committed
   retries, separated by a reload, kept the original surveyed landing
   available via **Restore previous local save**. The pilot archive test
   also restores a retried approach with its earlier checkpoint, rejects
   a stale tab and checks the pending upload receipt.
   On `afa84fd5` Opus 5.6 approved the other five fixes and found that
   **Try again** lost a survey earned on a retry. The lead reproduced
   the loss. The original landing and new slot both showed zero surveys.
   The revised replay started with no surveys, landed on the first
   retry, scanned, collected and reloaded. After another crash and
   retry, Chromium and WebKit both let the pilot cancel, restore the
   surveyed retry with its exact fuel, reload, then restore the original.
   A pilot archive replay also recovered the earlier orbit of a saved
   retry, checked both preserved files, and left the queued upload
   unchanged on a mismatched restore. Older retries with progress stay
   in **Preserved copies**. An empty practice landing alone adds no file.
   The crash screen warns about losing progress since a checkpoint.
   The second Opus review on `df1545df` raised another case. Restoring
   the original, optionally restoring a retry, then crashing again
   could lose either surveyed flight. The archive now checks which
   flight a retry will displace. The backup remembers whether the
   displaced flight was a retry. Guest and pilot tests of restoring the
   original, restoring both and swapping twice failed on the previous
   archive and passed on the correction in Chromium and WebKit. Each
   test closes and reopens the archive and checks the original drive,
   retry survey, earlier orbit and pending upload.
3. An unarmed, unaffordable draft stays editable until reload. Saves omit
   the entire plan and keep the survey, fuel and target. Both normal
   saves and a reload in the same task as a target change recovered
   progress. Guidance, service and jump checks remain strict.
4. During **First light**, the [impact warning](evidence/impact.png)
   takes priority. Loading the earlier orbit brought back **Scan this
   world**. The journal still has the mission. The phone capture kept
   the warning visible.
5. Before a second discovery, a pilot in The Great Unknown can trade a
   blocking first engine or shield for a drive. The review shows the full
   credit and resulting balance. A scanner stays fitted. All 300 purchase
   sequences across seeds 0–49 funded the drive. The matrix covered each
   first upgrade and both orders of a scanner and shield.
   On a 390 × 844 viewport in Chromium and WebKit, a seed 42 pilot traded
   the [engine for the drive](evidence/drive.png), jumped to Sol and
   resumed over Earth with one survey and 17,500 kg of fuel.
6. The range rule now follows the atmosphere. In Chromium and WebKit a
   stock Sol pilot accepted **First light** at Saturn, scanned, resumed at
   740 km, collected in vacuum and [filed for two merit](evidence/saturn.png).
   Board, HUD and assignment all showed 820 km. Simulation also covered
   an upgraded ship, the 820,000 m inclusive limit and rejection one
   metre beyond.

The earlier position is local to the browser and pilot. An import or
cloud copy that starts during an unsafe approach cannot recreate missing
history. The earliest available pose can itself be dangerous. These
checks use software rendering on Boat and disposable local profiles.

## Verification on `54fe948c`

### Restore order and network loss

The [browser regressions](../../../tests/e2e/flight-sync.spec.ts) use
IndexedDB in Chromium and WebKit. For each engine and each of the guest
and pilot archives, they exercise three orders before another crash.
All twelve failed against the archive on `df1545df` and passed with the
new rules. A separate exercise forced a full disk, an occupied preservation
key and a stale restore. Both engines kept the existing flight, original
backup and upload receipt intact for both profiles.

Two additional Chromium runs used real game controls, a local test identity,
the production save API and a disposable PostgreSQL 16 database. Both
started with a Moon landing and no surveys. The pilot launched, crashed,
chose **Try again**, landed, scanned, collected and reloaded.

| Next choices | Result |
| --- | --- |
| Crash and retry, restore the original, restore the earned retry, then crash and retry a third time | The original was still the backup. The surveyed attempt remained selectable. Both devices had received the earned flight before the third crash. |
| Restore the original immediately, crash and retry, then restore the earned retry | [Both restore choices](evidence/pilot-retry.png) survived. The original was still playable after recovering the survey. |

Each run disconnected the save API while restoring the earned retry.
After a reload the first device held one survey and an upload request.
The cloud still held zero surveys. Reconnection brought the server up to
one survey. A fresh 390 × 844 browser profile resumed on the Moon with
the same fuel and survey and no guest slot. The first device could
still restore the original zero-survey flight.

### Build and simulation

- All 295 Chromium tests in 64 files passed. We compared the completed
  titles and source locations against the four Playwright shard lists.
  Each listed test ran exactly once, including the 69 cases grouped for
  disposable database access. All nine focused WebKit tests passed.
- TypeScript, ESLint and Prettier passed. All 2,626 tests across 273 files
  passed with the production Earth tables, lunar and correction sweeps
  and disposable PostgreSQL 16.
- The production bundle passed the asset and notice checks and eight
  HTTP tests. All five software browser launches passed. Time to readiness
  ranged from 1.69 to 2.36 seconds. Chromium used WebGPU. Chrome, WebKit,
  Firefox and Edge used WebGL2.
- One earlier WebKit process exited while opening a browser context
  before the draft test began. A fresh WebKit session passed the test
  in isolation, then passed all nine focused cases together.
  A temporary phone replay originally sent the atlas shortcut before
  the flight view had focus. Waiting for focus reproduced the jump
  and reload on both engines.
- A separate local compatibility check combined `54fe948c` with the
  competing flight menu changes on `cfe0ab9d`. We resolved overlapping
  edits in the README, flight menu and its stylesheet in a temporary Git
  index. The combined tree `86b5d473` passed type checking, 77 unit tests
  and 41 Chromium cases. Neither branch was changed by that check.

The phone runs use emulated screen sizes. The account runs do not
verify live sign-in, email delivery or real cloud storage. No public
deployment, live pilot data or native Apple device was used.

## Final verification

**Reviewed code** `4772edca38e946c06f84c91d13777cf541d3308d` on top
of `54fe948c`. The only further production change is in the local
[archive](../../../src/game/archive.ts). A damaged previous backup could
block the first retry even when the current flight was healthy. Chromium
and WebKit reproduced the failure before the correction. The retry now
keeps the damaged original in **Preserved copies** and makes the healthy
flight available through **Restore previous local save**.

### Independent review

Claude Opus 5.6 High approved the six changes on both revisions. On
`54fe948c` the reviewer exercised 1,040 sequences of 14 actions, half
as a guest and half as a pilot. The [review log](../../../reviews/LOG.md#fg--game-fundamentals-recheck--27-december-2026)
records the earlier failures and corrections.

On `4772edca` the reviewer independently exercised 12 kinds of damaged
backup as guest and pilot, each via a retry and a saved retry restore.
All 48 cases failed on `54fe948c` and passed on `4772edca`. Another
240 sequences mixed restores, retries, saves and backup damage. No
protected flight or damaged original was lost in these checks. The
reviewer also passed all 16 earlier probes, including 240 low lunar
checkpoints, 300 first purchase sequences and both sides of Saturn's
820 km limit. The storage probes used an in-memory database.

### Browser and simulation results

- TypeScript, ESLint and Prettier passed. The production build succeeded.
  All 2,626 tests across 273 files passed with PostgreSQL 16, the Earth
  data and full lunar and correction sweeps. The focused command below
  passed all 127 cases across nine files.
- **All 296 Chromium tests passed across 64 files.** We compared the names
  and source locations from Playwright's complete test list with the
  results from groups of 46, 56, 56 and 68 cases and a 70-case group
  with a disposable PostgreSQL database. All five groups ran the reviewed
  commit. Every expected case ran once with no skips or retries.
- The packaged data and third-party notice checks passed, as did all
  eight HTTP tests. The game started in Chromium using WebGPU and in
  Chrome, Firefox, WebKit and Edge using WebGL2. We also blocked the
  Earth imagery request and recovered via the touch retry button.
- All 29 WebKit tests covering recovery, sync, save safety and upgrades
  passed. Four more Chromium and WebKit cases exercised a full disk,
  stale restores, occupied keys and profile isolation.
- Chrome, Firefox and Edge each passed 13 focused tests of restore order,
  slot repair, damaged backups and interrupted writes.
- We repeated the local compatibility check with `cfe0ab9d` after the
  backup fix. The combined tree `a3cf4f5c` passed type checking, the
  production build, 127 focused tests and all 30 Chromium cases in
  `flight-sync` and `mode-start`. The combined delivery uses those
  exact resolutions in the README, flight menu and its stylesheet.
  The integration commit `c5523f08` matches that tested game code and
  test suite.
- Eight additional tests used real IndexedDB in Chromium and WebKit.
  Each engine covered both guest and pilot flight saves and saved retry
  restores. A second writer changed a backup between reading it and
  saving. We also forced the final slot write to fail after queuing the
  old file for preservation. The game refused both writes, left the old
  save and pending upload intact and retained the second writer's data.
  The same tests confirmed that an identical preserved copy can be reused.
- Eight more Chromium and WebKit checks changed an earlier checkpoint
  without updating its recorded digest. We tested both the current
  flight and the backup as guest and pilot. The retry failed safely.
  The current flight stayed readable. The slot, backup, damaged row,
  preserved copies and upload receipt were unchanged. Putting back the
  original checkpoint in the test database let the retry save normally.
- In Chromium and WebKit we started on the Moon, scanned, collected
  dust, reloaded and placed a damaged older row in the local backup.
  We launched, cut thrust, crashed, chose **Try again**, landed and
  reloaded. Both engines [offered the original for export](evidence/preserved.png).
  The downloaded file matched all 95 bytes of the expected binary
  encoding. After **Restore previous local save** and another reload,
  both engines recovered the surveyed landing and its exact fuel level.

### Repeating the focused checks

In a prepared [Boat fork](../../../ops/BOAT.md), run the following from
the project root. These are the committed regressions. The independent
reviewer's generated sequences and the additional fault injections were
separate checks.

```bash
export CI=1 LIBGL_ALWAYS_SOFTWARE=1 TGU_SCREEN_MATRIX=1
pnpm exec vitest run tests/{flightCheckpoints,flightResume,surveyJourney}.test.ts \
  tests/m6-{destinations/survey,progress/driveTrade}.test.ts \
  src/flight/journeyOrbit.test.ts src/game/{archiveLifecycle,campaignHint,missionBrief}.test.ts
pnpm run bundle
xvfb-run -a pnpm exec playwright test \
  tests/e2e/{flight-recovery,flight-sync,save-safety,m6-flight}.spec.ts \
  --project=chromium --project=webkit --workers=1 --retries=0
```

### Limits

- Checkpoints and preserved attempts stay in the local browser and
  profile. They use storage. An explicit new flight, import or cloud
  restore can still rotate the single previous local save.
- The archive refuses a retry when it cannot verify the associated
  earlier checkpoint or cannot safely preserve the original. The raw
  preservation limit is 8 MiB. Cyclic values are unsupported. A damaged
  backup can be exported but cannot supply a playable earlier position.
- These runs use software graphics, isolated profiles and a local test
  database. They do not establish native device performance or exercise
  production sign-in or storage.

## Combined delivery

The combined build at `c5523f08` includes the save protections from
`925069d1`, the two flight modes from `cfe0ab9d` and the six fixes above.
All 2,628 tests across 274 files passed with the full sweeps and
PostgreSQL 16. The production build, type checks, formatting, lint,
third-party notices, packaged tables and eight HTTP checks passed.

One additional case failed in Chromium and WebKit. Save Earth, open
`/play?mode=unknown&galaxy=42&seed=7&body=moon`, interrupt graphics
startup and select **Restart flight**. The original launch rejected
the mixed parameters. The retry received only the mode and saved a new
flight before the pilot used a flight control.

The [mixed-link test](../../../tests/e2e/spot-links.spec.ts) now checks
both an uninterrupted launch and a failed first graphics context.
With the one-use preview flag, both browsers left the archive unchanged
after pausing and resumed the original Earth flight on reload.

All 46 Chromium checks passed on `c5523f08` across flight recovery,
sync, launch choices, upgrades, save safety and shared locations.
With the startup correction at `f27dcb64`, all 2,628 tests and eight
HTTP checks passed again. Chromium and WebKit each passed seven checks
on first flights, retries and mixed links. Both also kept a first
guest's choice through two failed starts and cleared the retry flags
without creating a flight.

The combined crash menu clipped the longer Exploration name next to
**Resume approach**. Its [saved flight selector](evidence/combined-select.png)
now uses a full row above the save details and action. We verified
the longest name with all three slots present at 320 × 568, 390 × 844
and 1220 × 790 in Chromium and WebKit. Both browsers kept the selected
save when the list emptied and refilled. The phone capture uses test
slots. The [Moon impact](evidence/combined-checkpoint.png) is from
the flight replay in the production bundle.

## A possible lunar encounter

Greptile identified an outbound Earth flight that could cross the Moon's
path before returning below Earth's surface. The forecast stops at the
possible encounter. On `6b53097a`, saving that flight with an empty tank
deleted the earlier orbit in both Chromium and WebKit.

The recorder now keeps the earlier checkpoint until a clear coast is
confirmed. The latest save reads **In flight near Earth**. The
[browser replay](../../../tests/e2e/flight-recovery.spec.ts) verifies
the empty tank on reload, rewinds to the original fuel load, targets
the Moon and checks that the new save came from the earlier orbit.
Both Chromium and WebKit passed. The flight file format is unchanged.

The combined CI run on `c5523f08` exceeded the five-second test limit
while simulating two independent departure searches in one test.
Separate cases now check departure and refusal, with the same search
limits, flight assertions and timeout.

## Combined verification after review

The code in `06080f6c` passed all 2,630 tests in 274 files with PostgreSQL
16, the Earth tables and the full lunar and correction sweeps. The two
departure cases took 736 and 755 ms. The production build, type checks,
lint, formatting, packaged data, notices and eight HTTP cases passed.
We also ran 81 focused tests with a fresh PostgreSQL cluster at that commit.

Chromium and WebKit passed all 46 sync and save-safety cases between them.
The empty-tank return also passed in Firefox, Edge and Chrome. In all five
browsers a separate test with an isolated pilot archive interrupted a save,
restored a retry and its earlier flight, checked the cloud cursor and
confirmed that a clear orbit retired the checkpoint. We used a local
profile and IndexedDB for this test. Live sign-in and native Apple device
performance remain unverified.

The [Opus review](../../../reviews/LOG.md) covers failed writes and the
limit on long trips. If a ship coasts from Earth to Mars without reaching
another confirmed clear orbit, its earlier checkpoint may be back at Earth.
The latest flight stays available until the pilot flies from the checkpoint.

## Sandbox orbits between moons

The WebKit Saturn restore failed on `8866e09a`. The pilot still had the
right ship and target, but the save said **In flight near Saturn**. The
forecast stopped at the innermost moon even when the ship stayed entirely
outside its reach. The same problem affected the Mars start.

The [orbit checks](../../../src/flight/sandboxOrbit.test.ts) now require
all four authored Sandbox orbits to advance the checkpoint. Burns from
the Saturn start towards Tethys or Dione must retain it. Both the Mars
and Saturn cases failed before the fix. All 80 focused checks passed
afterwards, including the uncertain Earth return. WebKit passed the
original [Saturn restore](../../../tests/e2e/sandbox-orbits.spec.ts)
with the same label, target, view, fuel and refuelling assertions.

Phobos has a 7.23 km sphere of influence and an 11.08 km radius. We
aimed a circular Mars orbit 9.16 km outside its apoapsis, then another
9.16 km inside its periapsis. Both paths were marked clear on `d893aacc`.
The flight simulation reached the surface after 23.52 and 23.56 seconds.
The forecast now includes the surface, terrain and atmosphere as well
as gravity. It preserves the checkpoint on both paths and still accepts
the clear Sandbox orbit.

On `8d07361a`, Chromium, Chrome and WebKit each passed the Saturn restore
and the empty-tank Earth return without retries. The 81 focused tests
and both simulated Phobos collisions passed. The full run passed 2,632
tests in 274 files with PostgreSQL 16, the Earth tables and the full
lunar and correction sweeps. The production build, type checks, lint,
formatting, packaged data, notices and eight HTTP tests passed.
Claude Opus 5.6 High [approved the forecast](../../../reviews/LOG.md)
after independently replaying both collisions.
