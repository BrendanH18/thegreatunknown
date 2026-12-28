# G106 · Page exit with Sandbox recovery already occupied

Added three guest journeys in [flight-resume.spec.ts](../../../../tests/e2e/flight-resume.spec.ts).
The game writes the Sandbox interruption before Earth opens. Targeting
the Sun and dispatching `pagehide` in the same task leaves the interruption
for the next document. The test checks its mode, target, ID and date
and compares a hash of the JSON representation of the stored copy.

On Earth the pilot selects Mars. The existing hook delivers `pagehide`
from the real IndexedDB transaction's completion event, immediately
before the game's callback. A marker confirms the hook ran. The test
reads storage and history before a real reload and compares the
committed revision, digest, timestamp and target with the resumed flight.
There is no digest stall, synthetic archive write or injected history.

## Player journeys

- **Fresh Earth** starts empty. The first save must reopen in Earth
  orbit with Mars targeted, without a chooser or a backup.
- **Start over** begins with the Moon targeted and an earlier Earth
  survey already in the backup. The Mars write moves Moon into the
  backup and the survey into Preserved copies exactly once. The test
  hashes the actual bytes of both copies and checks the list for extras.
  Both fresh starts require the exact exit ID from the device stamp
  and its retirement on reload.
- **Continue** verifies the Moon save first. Exit keeps that choice,
  so a later Mars write with a different ID requires a decision. Choosing
  Continue again must restore the Mars target and keep the survey backup.
  Another reload checks that the chooser does not repeat.

## Reproduction and verification

Boat `bx_7uwmpf86` ran the test from `4ee392b2` against two production
bundles, using Chromium and Linux WebKit with two workers. The earlier
bundle came from a separate export of `c2b646b7`, the parent of
`515d3608`. The supplied `e37d1cb4` bundle has the same game source
as the assigned checkout at `a110315c`.

Before the fix, both engines showed **Continue Exploration · Earth**
and **Start over…** after the fresh launch and the restart. All four
failure traces showed `pendingStart=mode=sol` without a `startCommit`
in history. IndexedDB held the Mars target and a commit ID at revision
1 for the empty slot or revision 3 after replacing Moon at revision 2. The Sandbox
interruption was unchanged. Both Continue cases passed, including
the second reload.

On `e37d1cb4` all ten browser checks passed in 3.3 minutes, five per
engine. These included the two existing cases with an available recovery
key. Both engines resumed the exact Mars write automatically after a
fresh launch or restart. After Continue they asked once and reopened
with Mars targeted on the following reload. The reserved interruption,
backup and preserved file checks all passed. No new defect observed.
Deleted the sandbox and confirmed a subsequent lookup returned 404.

The 62 tests in `tests/flightResume.test.ts`, TypeScript, scoped ESLint
and Prettier passed. To run the browser checks against a built game,
use

```sh
TGU_SCREEN_MATRIX=1 pnpm run test:e2e --project=chromium --project=webkit \
  --workers=2 flight-resume.spec.ts -g 'closing (during commit|after hiding)'
```

Use `-g 'reserved Sandbox interruption'` for just the three new journeys.

## Scope

These checks use isolated guest storage and software graphics. They
exercise a controlled lifecycle event and a real browser reload. They
do not simulate a process kill, test native Apple browsers or cover
live accounts. The earlier stalled jump and service tests cover writes
that have yet to reach IndexedDB. No game source changed.
