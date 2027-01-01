# V03 recheck of 2ff00c17

These are review probes and generated game saves. Use a disposable Boat checkout with the installed candidate at `~/tgu`, the source of `e05cb7c4` at `~/prior`, and both using the same dependencies. The scripts use the Boat account's absolute paths. No network accounts or cloud saves are involved.

1. Set up [the third pass fixture](../../third/checks/README.md) with this base and candidate. Use `v03/common`, `v03/remote.ts`, `v03/check.ts`, `v03/study.test.ts` and `v03/pw.ts` from that pass. Copy these fourth-pass text probes under `v03` without the final `.txt`.
2. Copy the JSON files one directory up and `third/41-p1-manual-0-pads.json` to `~/recheck`. The inventory uses `~/recheck/third/flights.csv` and `~/recheck/revisit/checks/hidden.csv` from those review directories. Make `~/recheck/fourth` for the screen captures. Run the two inventory generators before the flight probes.
3. The Jupiter records use the G16 station saves with staged sample history. To recreate them, replace Callisto and Ganymede with Europa and Io in the third-pass Stormwatch probe and remove its assertion of successful filing. To open them in Chromium use the repository's `resumeGuest` fixture. They are raw records for that fixture.

```sh
for name in careful warn paidlive stations dynamic
do
  cat v03/common "v03/$name.ts" > "v03/$name.test.ts"
done
pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/{study,beyond}.test.ts
pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/{inventory,safety2,stations,dynamic}.test.ts
FLY=41:p1:hand:0:1,42:p1:hand:0:1,285:p1:hand:0:1,12:p1:hand:0:1,52:p6:hand:0:1,154:p6:hand:0:1,308:p1:hand:0:1,403:p1:hand:0:1
ERR=0 FLY="$FLY" pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/careful.test.ts
ERR=1 FLY="${FLY//:0:1/:0:2.5}" pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/warn.test.ts
DIR=-1 LEG=37:p1:0:3:paid:100 pnpm exec vitest run --config v03/check.ts --maxWorkers=1 v03/paidlive.test.ts
pnpm exec playwright test --config v03/pw.ts real.spec.ts
```

Inspect the printed flight outcomes. A probe can run to completion even if its pilot crashes. The zero after `hand` means no extra time hovering. The last argument is the reaction time in seconds at Cut. The hand pilot uses controls and rounded readings. Unrounded quantities in the logs are diagnostic. The 37 descent to the final approach uses a scripted direction, followed by real controls on ascent.

The browser pilot resumes a verified post-service record at 1×. It uses the two on-screen yaw buttons, the throttle slider, the landing instruments and the repository clock. It skips no physics ticks. The pointer checks on both layouts used the same initial turn with pointer-down and pointer-up in place of the buttons' Enter key events. The tests use a built copy of the game. See [selected results](replays.txt).
