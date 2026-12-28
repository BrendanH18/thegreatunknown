# G10 · Load the flight that was restored

The [restore failure](../../basic-play/HANDOFF.md#2-saving-can-stop-while-rewards-keep-arriving)
occurred after replacing the active slot. The menu still offered the old
ship even though it could no longer autosave.

The menu remembers the confirmed replacement across refreshes and
visits to Account & saves. The close button and Escape stay disabled
while the archive commits that replacement. After a successful write,
**Load restored flight** loads the verified selection.
Escape leaves the old ship paused. The pilot can still inspect backups,
export, start again or load a different flight. The old ship's atlas,
link and Sandbox service are unavailable.

An intervening write requires a fresh review. A multi-slot browser
transfer also needs review if the active revision changed, since the
transfer reports a batch without individual save headers. A failed
download or a restore of a different slot leaves the current flight
available. No change to save formats, autosave scheduling or sync.

## Reproduction and evidence

1. Scan Earth, target the Moon and let the flight autosave. Start over,
   target Mars and wait for autosave. Restore the previous Earth flight.
2. Check [the desktop menu](chrome-guest-restored.png) and
   [the touch menu](webkit-pilot-restored.png). Cancel the ordinary Load
   confirmation, press Escape again, open Preserved copies and close it.
   Load the restored flight. The Moon is targeted. The backup still holds
   the Mars flight.
3. Target Earth and collect dust. Wait for autosave and reload. The
   [journal](webkit-pilot-reloaded.png) shows 4 data and 2 resources.

Boat `bx_v5zh76fy` used the prepared `28e6e9c2` tree with the changes
in this commit. The captures use software WebGL2 on the low preset,
Chrome at 1440 × 900 and Linux WebKit at 390 × 844 with touch emulation.
The account tests use a local API with simulated Clerk sign-in. No live
account, native Apple device or production deployment was involved.
The sandbox was deleted after verification.

## Verification

* TypeScript, Vite production bundle, ESLint and Prettier passed.
* 52 unit tests passed across flight resume, departure, destination and
  survey guidance.
* 100 Playwright cases passed in Chrome and WebKit across flight menu,
  backup, cloud, sync and save safety. The final change also checks the
  active revision when a replacement fails with an archive conflict.
  All 22 focused checks of that build passed across the two engines,
  covering a failed and a delayed cloud download, an abandoned button,
  writes during confirmation and after restore, and browser transfers
  affecting the current slot or a different one. These included repeat
  runs of the reward and reload journey, stale-tab protection, a damaged
  berth, a rejected import and the independent Sandbox flight.
