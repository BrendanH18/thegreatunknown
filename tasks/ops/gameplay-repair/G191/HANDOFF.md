# G191 · Which save triggered Collect?

The original [countdown test](../../../../tests/e2e/countdown-save.spec.ts)
could collect on the burn plan's notification. Its initial poll checked
for zero surveys. Both the first Earth save and a later plan save met
that condition. Every successful Earth write posts the same `null` to
`thegreatunknown.flight.sol`. The button can already say **Collect**
while the earlier write is still in progress.

## Chromium timing

Boat `bx_nxhktka8` had the supplied production bundle `e26386c1` and
checkout `7d5dee0a`. Temporary Playwright probes recorded the native
IndexedDB requests, transaction outcomes, channel sends and deliveries,
button and warning, and navigation events. The new document read the
slot, revision, commit stamp and interruption together before the flight
adopted them. Each case kept the independent reader and the 2,700 s
countdown at 1×. The scan stopped at 240 ticks.

Three baseline runs passed. Revisions 1 and 2 had no survey. Revision 3
had the survey. Its recovery delete completed before the post. Collect
queued an atomic recovery add with the sample and called `commit()`
within 2.20 ms in all three. None received the add callback by
`pagehide`. All three new documents found the sample in recovery and
resumed with **Inspect**. In one run the warning was still painted at
delivery, so its visibility alone cannot identify the message.

To overlap a real plan write with scanning, hold the first digest after
Earth's first post. Release it from a DOM observer when **Collect**
appears. The initial poll saw revision 1. The survey interruption
committed against revision 1 with the pending plan ID. Revision 2 then
committed with zero surveys and posted while **Rewards unsaved** was
visible. The game started a guarded read to move the survey copy to
revision 2. The old test clicked on that post.

| Milliseconds from Collect | Observation |
| ---: | --- |
| −93.05 | Plan notification sent |
| −91.77 | Recovery read requested |
| 0 | Collect and reload in the plan notification task |
| 1.26 | `beforeunload` |
| 1.53 | Independent reader starts |
| 2.17 | Recovery read succeeds |
| 2.29 | Survey-only replacement queued against revision 2 |
| 101.24 | `pagehide` without a sample transaction |

The sample was waiting for the preceding refresh to establish ownership.
The new document found zero surveys in the slot and one survey without
the sample in recovery. The pilot saw **Collect C**. The read succeeded
and no delete was due. In a paired probe with the same digest gate,
matching the message to revision 3 allowed cleanup to finish. Collect
queued the sample within 1.26 ms and the pilot saw **Inspect**.

## Other ways to reach the same symptom

Each row is one deliberately selected ordering on the same build.
The speed edit dispatched `]` then `[` without advancing the clock.

| Intervention | Outcome |
| --- | --- |
| Speed edit in a microtask after the survey slot put, before commit | The changed generation skipped cleanup. The actual survey receipt cleared the warning, but Collect needed a guarded read at +2.02 ms. No callback or sample put by +150.26 ms. **Collect C**. |
| Same edit after the survey recovery delete request | Cleanup completed. The receipt led to a fresh sample add and **Inspect**. |
| Collect and reload just after that delete request, before the receipt | The warning was visible. A guarded read started at +2.00 ms and had no callback by +129.81 ms. **Collect C**. |
| Force the delete transaction to abort, then collect on the survey receipt | The request reported `AbortError`. The guarded read had no callback before navigation. **Collect C**. |

All three losses here left the verified survey in revision 3 and the
old survey-only interruption based on revision 2. The first case warrants
a product check of whether the verified write still owns the exact
interruption after a later control edit. Keep newer edits dirty and
protect another tab's copy. The lead owns the product changes.

These runs establish real loss windows and an ambiguous test trigger.
The earlier shard's button assertion alone cannot identify its ordering.
The probes do not measure frequency, process termination, physical
devices or account sync.

## Regression and checks

In `4179a8e5` the test observes the original `slots.put` for Earth and
decodes the supplied bytes. It ignores writes without a survey. It sends
one unrelated null notification before opening its listener, still
inside the survey write. Only one flight writes in this fixture. The
other connection only reads. Earlier sends cannot reach a newly opened
channel. This test makes no claim about identifying concurrent writers
from null messages in the game.

The test restores the native method and uses the real notification.
No new storage request, timeout or round trip separates receipt, click
and reload. The test still checks the pending reader, **Inspect**, the
verified slot and empty interruption, 4 data, 2 resources and the
disarmed 10 m/s burn at T+2696.

All six runs passed on the supplied build, two each in Chromium, Chrome
and Linux WebKit. The test blob matched `3b2c8ec7`. TypeScript,
scoped ESLint with zero warnings and Prettier passed.

```sh
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e \
  --workers=1 --project=chromium --project=chrome --project=webkit \
  countdown-save.spec.ts -g 'survey save receipt' --repeat-each=2
pnpm exec tsc -p tsconfig.node.json
pnpm exec eslint --max-warnings 0 tests/e2e/countdown-save.spec.ts
pnpm exec prettier --check tests/e2e/countdown-save.spec.ts
```

Two extra Chromium probes checked the test itself. With the digest
gate, the corrected listener missed both the late revision 2 post and
the deliberately unrelated message as intended. It received the
revision 3 post, queued the sample in 2.38 ms and passed. In the
negative control, opening the listener just before the deliberately
unrelated send reproduced **Collect C**. The new document still had
revision 2 and only the survey in recovery.

The temporary probes stayed on Boat. The sandbox was deleted and the
next lookup returned 404.
