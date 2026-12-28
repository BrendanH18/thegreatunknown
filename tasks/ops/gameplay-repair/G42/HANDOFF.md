# G42 · Survey rewards and the last safe flight

**Later display change.** The [first warning](../lead/survey-before.png)
now says **Autosave paused**. **Reload loses rewards** appears once
the pilot [earns a reward](../lead/survey-collected.png) with saving
still blocked. [Rewards unsaved](../lead/survey-pending.png) stays up
until the local write succeeds. The earlier captures follow.

During a manoeuvre or an unsafe approach, **Reload loses rewards** appears
beside Scan and Collect before use. Both actions still work. Their receipts
say **Unsaved**. **Flights → New & saved flights** explains how to resume
saving. Let Autopilot finish the manoeuvre. When a safe checkpoint becomes
possible, **Rewards unsaved** stays until the local write is verified.

The writer tracks the generation of the newest discovery or dust sample.
An older save cannot clear a newer reward. A later fuel change leaves the
ship dirty without hiding a successful reward write. The HUD reads the
same eligibility check as the writer, including atmosphere, terrain,
support and manual guidance. It never requests a checkpoint. The surface
deck hides the survey button but still accepts keyboard surveys, so the
same status moves beside the entry instruments. At small sizes with the
tray open, height stays visible and centre distance remains accessible in
the description.

## Reproduction and evidence

* Start a stock Earth guest flight, choose **Fly to → Moon** and select
  Earth during Leave Earth. Check the warning during alignment and
  [before scanning at ignition](evidence/before.png), then
  [scan for 4 data](evidence/survey.png) and
  [collect 2 resources](evidence/collected.png). Check
  [the 320 × 480 controls](evidence/tray.png),
  [the flight menu](evidence/menu.png) and
  [the desktop HUD](evidence/desktop.png).
* During firing, the original slot still has 18,000 kg of fuel, zero
  surveys and no interruption copy. Reloading then returns to
  [the earlier orbit](evidence/rollback.png) with zero data and resources.
  In a second run, let the ship reach [the next coast](evidence/saved.png).
  After the verified write, reload shows Inspect and the Upgrades panel
  confirms 4 data and 2 resources.
* With a manual 300 m/s burn, hold verification open after cutoff. The
  [pending warning](evidence/pending.png) remains while storage still
  reports zero surveys. Release it and verify one survey and Inspect after
  reload. Both 60 s and 2,700 s countdowns retain the survey and dust.
* Change the target to Mars in another tab. The [old tab](evidence/stale.png)
  warns before the next edit, still awards data and dust and leaves Mars
  untouched. Load the updated flight to continue. A simulated
  [quota failure](evidence/storage.png) stays visible until a working retry.
* Hover above the Moon and use F then C with the surface deck open.
  Check the shield reading and warning before and after opening
  [the controls tray](evidence/deck-tray.png).

## Checks

Boat `bx_zg5ud7tb` ran type checking, a production build, changed-file
ESLint and Prettier, and 167 tests in nine Vitest suites. All passed.
Vite retained the large chunk warning. Browser checks used the low-detail
renderer, local browser storage and the project's test clock for the
timed journeys. The Moon runs use Chromium. The pending, stale, quota
and deck captures use Linux WebKit. No native Apple device or signed-in
cloud session was exercised.

Both stock Moon tests passed in the production build. Linux WebKit
passed the 13 Autopilot HUD, compact flight, countdown and survey cases
before the deck addition. For integration checks the sandbox also had
G41 (`9ef42d13`) applied. Chrome passed 24 of 25 checks in the broader
run including landing controls and holds. The new 320 × 480 deck check
caught a wrapped warning covering the hull reading with the tray closed.
Giving the readout its full row fixed it. The focused check passed in
both Chrome and WebKit with the tray closed and open.
The final Chrome rerun also passed the existing stale-tab recovery
case through loading the newer Sandbox flight. Boat confirmed deletion
of the sandbox.

## Boundaries

The local warning makes no claim about cloud sync. Cross-tab notifications
carry no save data. On a notification or focus the writer checks this
pilot's local revision. Without BroadcastChannel, or with a missing or
older revision marker, detection can take until focus, menu inspection
or the archive's normal conflict check. The archive still verifies
ownership before writing. There is no new persistent state, exit prompt,
save format or change to checkpoint safety. An earlier orbit cannot prove
that a later reward was lost, so there is no speculative notice on reload.
