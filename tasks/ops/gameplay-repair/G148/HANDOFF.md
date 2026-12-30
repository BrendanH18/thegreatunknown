# G148 · Paid arrivals on a slow browser archive

## OP93 F1

On Boat `bx_2358ne5s`, the production bundle rebuilt from `7e731b40`
reproduced the missing key in Chromium. The [jump test](../../../../tests/e2e/jump-readiness.spec.ts)
delays each versioned archive open response by 3.5 seconds, including
the error returned by a probe of an absent database. Independent reads
run at normal speed. While verification was held, the pilot saw
17,500 kg and the first read at reveal returned `undefined` for
`['autosave', 1]`.

The initial inspection still has three seconds. After an unavailable
inspection, the [recovery slot](../../../../src/game/autosave.ts) gives
the key check the same five seconds as the writer open. At a jump or
refit the [journey](../../../../src/flight/journey.ts) starts those
operations together. Aborting the candidate cancels the check and
stops waiting for the shared connection. The existing key reservation,
atomic insert, exact-ID recovery check and retirement rules still apply.

If inspection remains unavailable, the [writer](../../../../src/flight/flightProgress.ts)
gives verification one edit delay (900 ms) to finish. A still-pending
adoption save gets the existing recovery warning. A verified save or
disposal cancels the timer. An occupied key never triggers this alert.
There are no changes to cloud sync, save formats or history receipts.

## Checks

TypeScript, the production bundle, scoped ESLint and Prettier passed.
Vite emitted its large-chunk warning. The six Vitest files for flight
resume, checkpoints, station payload, flight start, archive lifecycle
and journey service passed 147 tests. These include cancellation while
both opens are pending, retention of the departure, a slow verified
save with unavailable recovery, a quick save and an occupied key.

A temporary probe in Chromium and Linux WebKit opened an empty archive
and threw an error on each key cursor for the interruption. It checked that at least three
inspections failed. The pilot spent fuel in Sandbox and chose Refuel.
Holding the archive digest after the view changed showed the
[warning at 18,000 kg](recovery-unavailable.png). The verified slot
still showed the spent fuel and the interruption key was empty. Releasing
the digest saved 18,000 kg and the warning disappeared.

The first version of the delay test wrapped one IndexedDB factory
instance. Linux WebKit counted only one delayed open, even though the
reload worked. The test now wraps the factory prototype and requires
more than two delayed callbacks. On the rerun both browsers saw the
key at reveal and verified the 17,500 kg arrival at `hyg/16496` after
reload. Both also passed the original paid jump and G142's failed
launch check and failed store creation. The six changed TypeScript
files matched the isolated checkout by Git object ID.

The final run passed 28 cases, including both temporary probes. Both
browsers also passed the three G77 refresh journeys, blocked storage
and all six recovery race tests. The assigned Boat was deleted and
the subsequent lookup returned 404.

Run the 26 tracked browser cases against a production bundle with

```sh
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e \
  --project=chromium --project=webkit --workers=2 \
  autosave-race.spec.ts mode-start.spec.ts jump-readiness.spec.ts \
  -g 'autosave-race|survives refresh during|refresh during a jump after|blocked storage allows|a paid jump survives'
```

## Limits

An occupied key stays with its original flight. When the check keeps
failing, reload before verification can still lose the arrival. No test
used a live account, a native Apple browser or a physical process kill.
