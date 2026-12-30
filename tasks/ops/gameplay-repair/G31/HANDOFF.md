# G31 · When a survey has to wait for autosave

> **Later changes**
> The frames below predate the [reward and autosave states](../G42/HANDOFF.md).
> The [current survey tray](../lead/survey-tray.png) keeps its target and range.

The survey control shows **Autosave paused** for a manual plan during
firing and for an Autopilot burn or steering leg, including its alignment
and wait. The warning is a separate status and part of the control's
accessible description. It leaves the scan action, range, progress bar,
flight log, mission, guidance and takeover controls in place. Manual
alignment, waiting and coasting still use the disarmed save from G02.
Ordinary throttle input alone does not trigger this cue.

## What the pilot can rely on

The warning clears when the blocking guidance phase ends. It does **not**
confirm a write. Check **Flights → New & saved flights** before leaving.
A survey or sample triggers a save attempt immediately. During a blocked
phase, both that attempt and the interruption copy use the same safety
check. While running, a rejected checkpoint normally schedules a retry
after two seconds of wall time. Other unsafe flight conditions, a paused
clock, a changed slot or a storage error can delay or prevent a save.

No change to earning, flight, checkpoint safety, save files or sync.
A reliable way to retain mid-burn rewards across a reload would need
separate recovery design. Copying a new journal onto the last safe orbit
could restore spent fuel and attach events to a ship that never made the
trip. A future HUD that stays up through verified commit would also need
the writer's actual status. The guidance display alone cannot supply it.

## Earth to Moon on Boat

In a stock Earth guest flight, engage **Fly to… → Moon**. During Leave
Earth, select Earth again and scan at 1×. Collect dust as soon as the scan
finishes. The first burn showed 222.1 seconds and a stock scan takes four.
Chrome on Boat used low detail, real game physics, the project test clock
and browser storage. These are simulated flight durations.

* [Before Scan at 320 × 480](evidence/small.png), [survey credit](evidence/survey.png)
  and [desktop collection](evidence/desktop.png) show the warning alongside
  the actual actions and rewards. [Opening Controls](evidence/tray.png)
  leaves Disengage and the warning visible.
* [During firing](evidence/later.png) the sample is visible and the
  [saved flight](evidence/menu.png) still has zero surveys. The
  interruption slot is empty.
* [Reload during that phase](evidence/rollback.png) resumed the earlier
  orbit with the Moon targeted, 18,000 kg of fuel and zero surveys.
  This separate run reloaded about 30 seconds into firing. The slot
  digest and revision were unchanged and there was no interruption copy.
* [On the next coast](evidence/saved.png) the warning clears and the burn
  completion is visible. In this run the slot reached one survey and
  5,919 kg of fuel. [Reload after that write](evidence/restored.png)
  retained the dust and survey with Autopilot off.

## Checks and limits

Boat `bx_7ybdvz6u` ran type checking, the production bundle, changed-file
ESLint and Prettier, and 73 tests covering guidance, HUD markup, Autopilot
and checkpoints. All passed. The bundle retained the large chunk warning.
The sandbox was deleted after the checks.

The HUD, countdown save and compact flight suites passed in Chrome and
Linux WebKit. Chrome also passed the entry instrument suite. That makes
17 Chrome and 11 WebKit cases. Two WebKit contexts crashed on creation
and both cases passed on a separate run. The 300 m/s manual plan test
checks the warning at ignition, rewards, the saved count before and after
cutoff, and the sample after reload. The two Moon flights above were
additional Chrome playthroughs. Steering was checked in the HUD fixture.
Native phones, assistive speech and account sync were not exercised.

The layout probe also flagged the clipped lesson text's box against Start
lesson on short landscape screens, as it did before this change. At
390 × 720 it flagged the sound button's hit area against the collection
message box. The text and icon were visibly separate in the
[capture](evidence/collectedphone.png). Neither flag involved the
warning or the takeover control.
