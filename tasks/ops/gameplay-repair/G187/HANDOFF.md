# G187 · Collect during a 2,700 s countdown

The [browser regression](../../../../tests/e2e/countdown-save.spec.ts)
keeps the ordinary and immediate reloads and adds an immediate reload
with a competing archive read. Scan opens a second guest connection.
Collect schedules a microtask to read the Earth slot key repeatedly
in one read-only transaction. The click and reload calls stay adjacent.
The reader starts after both calls return. A session marker checks
that the read started and had not completed before navigation.

## What survived reload

On Boat `bx_dkybjcch`, the supplied `50697699` production bundle passed
all six unmodified immediate reloads in Linux WebKit. A temporary probe
traced the lifecycle, IndexedDB operations and digest calls. An init
script in the new document opened the guest archive independently and
read the slot, revision and interruption together before flight adoption.

In a failing run, extra requests kept the game's first read active.
Times below are milliseconds after dispatching Collect.

| Time | Event |
| --- | --- |
| 3.9 | The archive opened a read-only transaction. |
| 4.6 | WebKit dispatched `beforeunload`. |
| 6.5–6.7 | The recovery writer added a copy with one sample and called `commit()`. |
| 12.5 | WebKit dispatched `pagehide`. Neither transaction had reported completion. |

The new document saw the same Earth slot as before Collect, revision 2
with digest prefix `e981ec1d97`, one survey and zero samples.
`['autosave', 1]` was absent. The flight reopened with **Collect C**.
No digest call or ordinary slot write preceded that loss. In two other
runs, recovery got ahead of the read and the pilot kept the sample.
The original shard's screenshot establishes the symptom alone.

## Comparison

The new test uses an independent reader to exercise that ordering
without changing any application methods. On the supplied bundle
all three WebKit runs failed with **Collect C**. With G186's first
`flightProgress.ts` (Git blob `83b5a846`) all three passed. In the
separate probe against that build all three recovery inserts preceded
the first read and `beforeunload`. At reload, the unchanged survey
sat beside a recovery copy with parent revision 2, a pending commit
and one sample. The resumed game wrote revision 3 with the sample
and retired the recovery copy.

The production rebuild with [G186](../G186/HANDOFF.md) commit `6736f220`
passed all four countdown tests and a separate instrumented reload
in each of Chromium, Chrome and Linux WebKit. In WebKit the recovery
writer called `commit()` at +1.9 ms. The competing read began at +2.5 ms,
the write completed at +3.7 ms and `beforeunload` ran at +5.5 ms.
The pilot returned to Earth with **Inspect**, 4 data, 2 resources and
the 10 m/s plan disarmed at T+2695. Chromium and Chrome dispatched
`beforeunload` before the competing read. Both still recovered the
sample from the separate copy and retired it after verification.

After applying G186's legacy copy check (`85a9f5d2`) all 18
[recovery race checks](../../../../tests/e2e/autosave-race.spec.ts)
passed across those three browsers. These tests use the source module
on the local Vite server, including the background refresh that must
leave another tab's replacement alone. A separate temporary probe in
each browser opened two tabs in the same context. Both claimed one
older interruption without a pending commit. The first tab updated it.
The second tab's write returned false and its clear left the new ID
intact. The first tab could clear it.

Both 2,700 s cases passed in all three browsers on the final production
rebuild with `ed77b725` and `98bdc479` (six passes). The tracked test
matched Git blob `6f33f43f`. TypeScript, scoped ESLint and Prettier
passed on the first candidate. Vite emitted the large-chunk warning
on the rebuilds. The Boat was deleted and the next lookup returned 404.

To repeat the WebKit comparison on each production bundle, run

```sh
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e \
  --workers=1 --project=webkit countdown-save.spec.ts -g 'busy archive' --repeat-each=3
```

These checks use the guest archive, software graphics and real browser
reloads. They do not exercise a physical process kill, native Apple
devices or live accounts. A MiniBrowser crash in `newContext` would
precede the test body. All three baseline failures reached the
post-reload button assertion.
