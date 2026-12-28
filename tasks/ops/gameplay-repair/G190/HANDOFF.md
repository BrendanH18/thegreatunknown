# G190 · Collect while the survey save finishes

The [countdown regression](../../../../tests/e2e/countdown-save.spec.ts)
uses the real Earth save notification. The slot has committed but the
game may still be removing its interruption copy. The first notification
with Collect enabled triggers a click and reload in the same task.
The independent reader from [G187](../G187/HANDOFF.md) starts in a
microtask. The test checks that it was pending at navigation. Neither
the new case nor the earlier two immediate reloads wait for the old
copy to disappear before Collect.

## Browser comparison

Boat `bx_uq7h3jt9` used the supplied `200bcda6` production bundle.
Only the assignment list differs at `a1efe245`. All three runs of the
original WebKit busy reader test passed before the test changes.

With `cc99f9d6` Chromium lost the sample on all three receipt reloads.
The reader was pending and the resumed Earth button said **Collect C**
instead of **Inspect**. Linux WebKit passed all three. The main slot
held one survey and one sample with the recovery copy gone. The pilot
had 4 data, 2 resources and the disarmed 10 m/s plan at T+2696.
This case stops the simulation on the Collect prompt, four seconds
into the countdown. The other immediate tests still advance five
seconds and check T+2695. Both of those tests passed in both browsers
on the committed file (4/4). No product files changed.

Run against a built candidate with the existing dependencies.

```sh
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e \
  --workers=1 --project=webkit --project=chromium countdown-save.spec.ts \
  -g 'survey save receipt' --repeat-each=3
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e \
  --workers=1 --project=webkit --project=chromium countdown-save.spec.ts \
  -g 'immediate reload$|busy archive'
pnpm exec eslint --max-warnings 0 tests/e2e/countdown-save.spec.ts
pnpm exec prettier --check tests/e2e/countdown-save.spec.ts
pnpm exec tsc -p tsconfig.node.json
```

All three static checks passed. These browser results precede the
separate G189 quota repair and the lead's changes. The sandbox was
deleted and the next lookup returned 404.

## Timing probes

Temporary diagnostics on the same bundle logged IndexedDB operations,
the two navigation events and the recovered flight. Each cell below is
one reload with the independent reader, separate from the regression
runs. **Collect** means the pilot kept the survey but lost the sample.
**Inspect** means the sample reached the verified slot and the
interruption copy was retired.

| Collect trigger and reload | Chromium | Linux WebKit |
| --- | --- | --- |
| First appearance of Collect, same task | Collect | Collect |
| Survey verification held, same task | Collect | Inspect |
| Survey save notification, same task | Collect | Inspect |
| Survey recovery delete queued, same task | Collect | Inspect |
| Verification held, 50 ms timer | Inspect at 360 ms | Inspect at 99 ms |
| Verification held, 150 ms timer | Inspect at 197 ms | Inspect at 175 ms |

On the survey notification Chromium requested the old copy at +3.00 ms,
dispatched `beforeunload` at +3.43 ms and `pagehide` at +181.18 ms.
No read callback or sample put ran before teardown. WebKit received
the read at +3.64 ms, queued the sample at +3.98 ms and finished the
write at +4.96 ms, ahead of `pagehide` at +50.60 ms.

Six more probes omitted the competing reader. The same-task reload
on notification lost the sample in Chromium with the warning already
clear. The read started at +1.44 ms and had no callback by `pagehide`
at +225.85 ms. The same-task reload during held verification also
lost the sample in Chromium. WebKit recovered both. Both engines kept
the sample on a 50 ms timer from the receipt click, measured at 328 ms
in Chromium and 105 ms in WebKit.

The first appearance used a DOM observer. The verification probe held
the browser digest as in the manual ignition test, checked zero surveys
in the slot and one in recovery, then clicked while **Rewards unsaved**
was visible. The delete probe used a microtask after the actual IndexedDB
delete request. These probes selected orderings deliberately. Timer
values in the table are the measured delay from click dispatch to reload.
They cannot establish a safe delay or predict how often a pilot will
hit the window. Only animation timestamps were controlled for flight.
Browser storage and page navigation used real scheduling on Boat with
software graphics. No physical process kill, native Apple device or
live account was tested.

## Follow-up

The lead has the reproducer. Keep another tab's ownership checks and
ensure a collection at the survey receipt can queue a durable write
before navigation. Waiting for an empty recovery key before the click
would skip the failure. Recheck the receipt, both existing immediate
reloads and the earlier unverified survey separately on the repair.
The pending reward warning still matters when verification or an
earlier transaction has yet to finish.
