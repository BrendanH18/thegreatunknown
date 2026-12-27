# Game fundamentals review · 27 December 2026 UTC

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
   and offers a second choice only when there are two saves. In a replay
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
4. An impact warning takes priority over **First light**. Loading an
   earlier safe orbit brought back **Scan this world**. The journal still
   has the mission. The phone capture kept the warning visible.
5. Before a second discovery, a pilot in The Great Unknown can trade a
   blocking first engine or shield for a drive. The review shows the full
   credit and resulting balance. A scanner stays fitted. All 300 purchase
   sequences across seeds 0–49 funded the drive. The matrix covered each
   first upgrade and both orders of a scanner and shield.
   On a 390 × 844 viewport in Chromium and WebKit, a seed 42 pilot traded
   the engine for the drive, jumped to Sol and resumed over Earth with
   one survey and 17,500 kg of fuel.
6. The range rule now follows the atmosphere. In Chromium and WebKit a
   stock Sol pilot accepted **First light** at Saturn, scanned, resumed at
   740 km, collected in vacuum and filed for two merit. Board, HUD and
   assignment all showed 820 km. Simulation also covered an upgraded
   ship, the 820,000 m inclusive limit and rejection one metre beyond.

The earlier position is local to the browser and pilot. An import or
cloud copy that starts during an unsafe approach cannot recreate missing
history. The earliest available pose can itself be dangerous. These
checks use software rendering on Boat and disposable local profiles.
