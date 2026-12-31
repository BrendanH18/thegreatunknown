**Approve with small corrections**

Reviewed `16a8e978` against `9280d61d` on the running game.

**Can it cost a player progress?** No save already stored was lost or changed
wrongly in any journey. A landing that is still being stored can be lost
through one new link. **Can it mislead?** One menu line is false after a crash.

## Corrections

1. **Fly from Earth can drop the landing** (`src/ui/landing.ts:833`, link at
   167). The link shows at touchdown, before the landing is on disk, and by
   then "Saves after landing" has gone. If another flight's interruption copy
   is unresolved, the exit can't keep a second copy.
   Reproduce: leave an Earth survey only in the interruption copy, open the
   homepage Moon link, land, click **Fly from Earth** at once. Chromium lost
   the landing at 250, 400, 600 and 800 ms. The write took 0.5–2.5 s with
   software rendering, so a fast computer has a much shorter gap. WebKit
   stored it in 34–159 ms and lost it only on a click in the touchdown frame.
   Earth's save and copy were safe every time.
   Smallest change: on click, wait for `progress.wait()` (bounded, as the
   in-game menus do), then navigate.
2. **False advice after a crash** (`src/flight/flightProgress.ts`,
   `status()`). Moon link, scan, **Cut thrust**, crash, **New flight**: the menu
   says "Rewards unsaved · Land under control on clear ground or fly back to
   open space". That flight can't save again.
   Smallest change: move the `t.endCause` line above `if (rewardGeneration)`
   and add a rewards case to the test in `tests/flightResume.test.ts`.

## Passed

- Earth save plus newer copy, then Moon link or tagged link: crash, retry,
  landing, Back, Continue playing and Fly from Earth.
- Two tabs: the second stops promising a save and can't overwrite the first.
- Fake accounts: cloud-only Sandbox, expired session, offline and back, two
  devices. No cloud save was overwritten.
- Saving lines against the stored save: landing, low pass, station, burn (with
  a reload as the line cleared), full disk and recovery.
- Earlier checkpoint: cancel, close, load and reload.
- Live `891ea1cc` saves here and this build's saves there, guest and signed in.

## Not tested

Real accounts, real phones, a hardware GPU and Firefox. WebKit covered only
the Fly from Earth exits. I didn't run the repository's own test suites.
