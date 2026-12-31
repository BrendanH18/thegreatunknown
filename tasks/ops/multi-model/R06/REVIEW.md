# R06 review (V06)

Claude Opus 5.6 High, 30 December 2026, `07acde60` against `4b0be41d`, on
Boat `bx_ynyruw7u`. Fresh synthetic profiles, Low preset, software graphics.
The probes used the production build and real controls in Chromium. Stalled
and failing saves were simulated at IndexedDB. The accounts were the test
suite's local ones.

## Verdict: changes needed

The three original findings are fixed. The new warning gives advice that
destroyed a ship and its rewards when followed, and advice that never works
from a hover. The exits under Account & saves still lose rewards silently.

| Original | Result | Evidence |
| --- | --- | --- |
| M01.1 Switching drops rewards | Fixed for New flight, Load and Practice landing | All three warned. After Disengage in orbit the save arrived in 5.9 s, the next review had no warning and the rewards survived the switch. |
| M01.2 Reload under Autopilot | Fixed | Correct program named during a burn, a coast and a descent, as a guest, signed in and offline. |
| M01.4 Older tab undoes settings | Fixed | Three tabs with conflicting swaps, and a reset, kept 34 unique keys. |

## Must fix

### 1. “Disengage Autopilot” near the ground drops the ship

1. Open a Moon landing approach, press Cut, then Autopilot →
   **Descend and hover → Engage**. Scan and Collect.
2. Flights → New & saved flights → New flight → Start.
3. Follow the warning: Cancel, Return to flight, **Disengage**, wait.

**Expected:** advice that leads to a save.
**Actual:** the dialog says “Disengage Autopilot. Wait for autosave before
leaving.” Disengage cuts the engine. From a hover at 499 m the ship fell
and hit at about 40 m/s. The hull was lost and nothing had saved.
The menu behind the dialog says the opposite: “wait for Autopilot to finish
this manoeuvre”. The Autopilot help also says that taking over makes the ship
fall.
**Frequency:** the engine cut and no save came in 4 of 4 runs. Both runs
followed to the end lost the ship. The other two stopped while it was falling.
**Source:** `src/flight/flightProgress.ts:550` gives this advice whenever
Autopilot is busy. `busy` (`src/flight/autopilot.ts:767`) includes the
descent and the hover. Keep it for orbit. Near the ground, tell the pilot to
land or return to orbit under control.

### 2. “Wait for touchdown” never works from a hover

1. Open a Moon landing approach, which starts in a hover. Scan and Collect.
2. Open any switch, Cancel, return and wait as told.

**Expected:** a save, or advice to land.
**Actual:** “Wait for touchdown or climb above high terrain. Wait for autosave
before leaving.” The pad gap stayed at 25.0 m, fuel kept burning and nothing
saved. The status line in the same menu is right: “Land or reach open space
to save”.
**Frequency:** 2 of 2, watched for 60 s and 45 s.
**Source:** `src/flight/flightProgress.ts:550` uses the raw reason from
`src/flight/journeyRecord.ts:105`. `landingInProgress()` at line 87 already
handles this for the status line and the HUD.

### 3. Account & saves still ends a flight without mentioning the rewards

With a survey and dust unsaved during an Autopilot burn, each of these lost
both. The text was there before R06, but it is the loss M01.1 describes.

| Exit | What the confirmation says | Lost |
| --- | --- | --- |
| Import a file over the active slot | “This ends your active flight. Load the restored flight or choose another save.” | 2 of 2 |
| Switch to guest | “This ends your flight. Local saves stay on this device.” | 2 of 2 |
| Guest → Sign in or create account | “Your guest flights stay in this browser.” | 2 of 2 |

Sign out shows the same sentence as Switch to guest. Restore from cloud uses
the import confirmation. I read both but did not complete them.

R06 also adds a late, false warning after an import. The next Load says “This
tab can no longer save. Cancel to stay here.” The flight has already ended, so
Cancel only returns to the locked menu (2 of 2). The original build loaded the
import straight away.

**Expected:** the live loss warning before the step that cannot be undone.
**Source:** `src/ui/flightCloud.ts:346`, `:603` and `:626` never read the
save risk. The late warning comes from `src/ui/flightMenu.ts:671` and
`src/flight/flightProgress.ts:546`.

## Minor

1. **The Flights reminder outlives its use.** Reload during Fly to Moon, then
   target Mars and burn by hand. Flights still says “Autopilot off · Re-engage
   ‘Fly to Moon’ to continue” (1 of 1). It also runs on after other notices,
   as in “Export requested · check your downloads Autopilot off…”. Clear it
   when the target changes. `src/flight/journeyPanels.ts:122`, `:192`.
2. **A “this flight only” setting reverts by itself.** Block settings storage,
   turn on the colour-safe palette, unblock it, then change subtitles. The
   palette switches back off (2 of 2). The original build kept it (1 of 1).
   `src/flight/actions.ts:410` merges into the stored copy, which never had
   the first change.

## Every way out, with rewards at risk

| Exit | Result |
| --- | --- |
| New flight, Load, Practice landing, Earlier checkpoint, Earth Return fresh start | Warns, Cancel focused |
| Earth Return prepared transfer | Waits for the save. Rewards kept. |
| Observatory, Atlas jump, Sandbox service | Refused while Autopilot is busy. Nothing lost. |
| Transfer dialog | Already says unsaved progress is lost when the active slot is chosen. Read, not run. |
| Import, account changes | Silent, see must-fix 3 |
| Link in the same tab | Loses them with no prompt. The HUD shows “Reload loses rewards” beforehand. No prompt exists for Back or closing the tab (read, not run). Not new. |
| Crash, then Try again or New flight | The rewards went with the ship. The card does not mention them. |

## Is the warning true, and how often does it appear?

- Planned burn: Abort saved the rewards in 2.4 s. A countdown saves normally
  and shows no warning. Docked with the station panel open, no warning.
- Landed on the Moon, a sample saved in 8 s. On foot there was no warning.
- “Unsaved survey data and samples” appeared only when some were unsaved.
  Other losses say “flight progress since the last autosave”. If both are at
  risk, only the survey data and samples are named.
- With nothing of value at risk there was no warning in a fresh orbit, while
  thrusting, during an Autopilot coast or in an untouched landing approach.
  It appeared during an Autopilot burn, after one control input on a landing
  approach, and while leaving a station with its controls open. That seems
  reasonable. Climbing through Mars air gave correct advice to land or leave
  the atmosphere.

## Timing, reload, settings and Earth Return

- The game is paused behind the dialog, so nothing more can be earned there.
  Double click and a repeated Enter switched once. Enter on opening cancels.
- A save that failed during the switch gave “Autosave changed · review the
  flight again” with no disabled buttons, and a second confirmation left.
- A save that never ends disables the whole menu, including Return to flight,
  for 60 s per attempt, and the switch never happens. The original build does
  the same (2 attempts here, 4 there), so R06 did not cause it.
- The reload message did not appear after a second reload, a Disengage, a
  switch, Back, a reload after Back, in another tab or for another pilot. A
  start that asks “Continue or start over” did not show it either.
- For its ten seconds the message covers non-critical warnings. I found no
  playable route to a reload on an impact path with Autopilot engaged. The
  programs I tried were unavailable on one. After loading an earlier checkpoint
  and engaging a new trip, a reload named the right trip.
- Old, duplicate, malformed and oversized stored settings all gave a complete,
  unique key set. A swap in another tab released a held thrust key safely.
- Earth Return: Cancel while preparing, a hidden tab, a stalled save at both
  confirmations and Cancel during that wait all behaved. One complete return
  flew entry and approach, landed on the pad and took off again.

## Tests

- Unit: 421 passed in 27 files. The new settings and leave-warning tests both
  fail on the original source.
- Chromium: 110 of 110 passed across the requested specs and `m4-flight`.
- WebKit: 99 passed and 11 were skipped, with no failures.
- On the original source, 4 of the 5 new game tests fail. The Atlas jump test
  passes there, as the builder said it would. The new `flight-menu` test needs
  a fixture hook the original lacks, so I did not count it.
- No test covers advice near the ground or the exits in Account & saves.

# Recheck of cfa1a622

Claude Opus 5.6 High, 30 December 2026, `07acde60..cfa1a622`, on Boat
`bx_4tpnhztg` (its `src`, `tests` and `tools` trees match the commit).

## Verdict: approved, no must-fix defects

All five earlier findings are fixed. No instruction I followed with a normal
fuel load lost a ship. Five minor findings follow. The first two are the ones
I would fix before merging. Both are small.

| Earlier finding | Result | Evidence |
| --- | --- | --- |
| 1. Disengage near the ground | Fixed | From the 500 m hover, Climb to orbit → Engage instead reached a 100 km orbit and a saveable state. Also with 30 s of hover left above the reserve. |
| 2. Waiting for touchdown | Fixed | Settle from the 25 m hover landed on Moon, Mars, Titan, Venus, Mercury, Io, Triton and Europa. |
| 3. Account exits | Fixed | New Chromium tests cover guest sign-in, Switch to guest, Sign out, cloud restore and import. My own runs covered failing, slow and hung saves. |
| 4. Flights reminder outlives its use | Fixed, but now clears too soon | Minor 2 |
| 5. Flight-only setting reverts | Fixed, with a new conflict case | Minor 1 |

## Minor findings

### 1. An old failed edit overwrites a newer choice from another tab

1. Tab A: block settings storage, set volume to 0.2 and swap Scan to C.
   Unblock storage.
2. Tab B: set volume to 0.9 and swap Scan to V. Both are saved.
3. Tab A: change subtitles.

**Expected:** B's newer volume and key stay. **Actual:** A never shows them.
Its subtitles edit writes 0.2 and C back to the device, and B changes to
match. Field of view did the same (A 70, B 80, result 70).
**Frequency:** 3 of 3 runs. New in this commit. From the code, `07acde60`
took B's values here. I did not rerun it.
**Source:** `src/flight/actions.ts:146`. `syncSettings` puts every unsaved
field on top of the incoming settings, then sets `unsavedSince = next`, so
an older edit always wins. A field that B changed since `unsavedSince` should
take B's value. Different settings and different key swaps merge correctly,
and an edit A has undone no longer counts.

### 2. A touch of steering clears the Autopilot reminder

1. Engage Fly to Moon, wait for the coast and reload.
2. Turn the ship for a second, then open Flights → New & saved flights.

**Expected:** “Re-engage ‘Fly to Moon’ to continue” until the trip changes.
**Actual:** it is gone. Turning uses thruster fuel, and any change in fuel
clears it. A 0.1 s yaw tap costs 0.1 kg of 18,000 kg. Selecting a heading hold
does it too.
**Frequency:** 1 of 1 in the game. The flight rig showed the same cause for a
tap, a one-second turn and a hold. Waiting, scanning and time warp keep it.
**Source:** `src/flight/journeyPanels.ts:135`. Compare against a real burn
instead of exact fuel.

### 3. On phones the advice names a button that isn't on screen

1. At 390 × 720, hover at 500 m under Autopilot with rewards and open a switch.
2. Cancel, return and look for “Autopilot → Climb to orbit”.

**Expected:** a path the pilot can follow. **Actual:** there is no Autopilot
button. It is under **Maps**. The only Autopilot control in view is
**Disengage**, which cuts the engine.
**Frequency:** 1 of 1. By the stylesheet it applies below 1200 px wide or at
510 px high and less (`src/ui/hud.css:917`), so some laptops too.
**Source:** `src/flight/flightProgress.ts:104`. Say “Maps → Autopilot” there.
The other names match on both layouts: Climb to orbit, Engage instead, Rate
and Settle −0.5. Landing controls is under Flights.

### 4. Autopilot's coast to braking gets the manual landing advice

1. From a 100 km Moon orbit with rewards, engage Descend and hover.
2. Pause and open Flights during “Coast to braking”, below the terrain bound
   (13.9 km on the Moon).

**Expected:** “Keep Autopilot on”. **Actual:** “Land under control on clear
ground or fly back to open space”, at 1,700 m/s with Autopilot about to brake.
**Frequency:** every simulated descent (4 of 4). It lasts about 4 s at
Autopilot's own warp and nearly 10 minutes at 1×.
**Harm:** taking over cancels the descent. The ship did not hit the ground in
the following 5 to 20 minutes.
**Source:** `src/flight/flightProgress.ts:99` checks `busy`, which leaves out
coasting. Check `engaged` for the low coast.

### 5. A save that never finishes blocks every account exit

1. As a guest, make the flight's IndexedDB write hang. Scan.
2. Account → Sign in or create account → Continue, repeatedly.

**Expected:** after a fair wait, a way to leave with a clear warning.
**Actual:** each try waits 5 s and says “Autosave has not finished. Try again
or cancel to keep flying.” It was still refusing after 103 s.
**Frequency:** 1 of 1. A hung write is rare, and Cancel, Escape and opening
`/account` directly all work. A write that fails is fine: the pilot sees the
storage warning and can leave.
**Source:** `src/ui/flightCloud.ts:326`.

## The questions asked

- **Following the advice.** I ran the real flight code without graphics, with
  the advice function copied from the commit, and flew the 500 m free fall in
  the browser as far as a steady Rate hover.
  - *Hover and braking:* climbing back worked from the hover after an orbital
    descent. An untouched hover reached its reserve after about 42 minutes and
    climbed home by itself with 261 kg left.
  - *Orbital Approach from Landing controls:* reached the 8 m hover, then
    Settle landed.
  - *Drifting at 5 m/s, or descending at 3 m/s while drifting:* Settle landed.
  - *Tipped 32° and falling from 500 m for 4, 10 and 16 s:* Rate stopped the
    fall each time, then Approach and Settle landed.
  - *Uneven ground:* Settle lost the ship at 1 of 6 marked spots. The advice
    says clear ground and the landing panel shows “Uneven ground”.
- **Layout.** The status and the dialog fit at 320 × 568, 320 × 480, 844 × 390
  and 667 × 375 with nothing cut off. The menu uses fixed text sizes, so
  doubling the root font size changes nothing. The status is one live region
  and did not change in 6 s of an open menu, so it is not read repeatedly.
- **Account wait.** Escape during the wait never changed the account, including
  after a double click on Switch to guest and Sign out (2 of 2) and after the
  hung save was released. A save that finished during the wait let the guest
  through once. The warning always came before leaving.

## Tests

- **Unit:** 735 passed in 60 files (`src/core`, `src/flight`, `src/ui` and
  `tests/flightResume.test.ts`).
- **Chromium:** 119 of 120 passed across the builder's 15 files. The other,
  `flight-resume.spec.ts:176` (an edit made while closing), lost its edit after
  the reload while my probes had the sandbox at a load of about 25. It then
  passed 6 of 6 repeats. This commit does not touch that code, so I put it
  down to load.
- **WebKit:** 109 passed and 11 were skipped across the same files. Four
  `save-safety` tests first failed because my run lacked the dev server on port
  5173. They passed with the project's config.
- I did not run the new tests against the old source.

## Not a defect in this commit

With under about 50 s of hover fuel at 25 m, Settle −0.5 runs dry before
touchdown (4 of 4, 33 to 103 kg). Approach first, then Settle, landed with 68
and 103 kg. The landing panel already gave the same Settle advice.

## Not tested

- Climbing out at speed in the middle of braking. My run had already reached
  the hover by then.
- Low hover and Settle on Earth. The rig could not load its terrain.
- Native phones, screen readers and real browser text-size settings.
- Sign out against R05's expired session, which the builder also left open.
- Transfer browser flights with rewards at risk.

Sandbox `bx_4tpnhztg`: stopped. No source was changed, committed or pushed.
