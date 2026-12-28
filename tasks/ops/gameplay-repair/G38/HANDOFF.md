# G38 · Keep the Earth choice after Earth Return

## Reproduction

On `8aa55aa8`, Chromium on Boat `bx_68qfvn97` reproduced all three
observations. Save an Earth survey, then save Sandbox with the Moon
targeted. Reload Sandbox and choose **Flights → Earth Return → Fresh
orbit → Start Earth Exploration**.

* **Stay in orbit** and reload silently [opened Sandbox](before-reload.png)
  for the guest.
* **Prepare return → Transfer → Abort → Restart** also
  [opened Sandbox](before-restart.png) for the simulated pilot.
* With an empty guest Earth slot, starting Earth Exploration from a shared
  Moon orbit saved Earth at the automatic pause, before any flight edit.

## What changed

On `/play`, boot consumes `earthRestart` once and records the ordinary
`mode=sol` request in this entry’s `pendingStart`. Removing the planner or
menu fragment keeps the request. Refresh and Restart therefore check Earth
again. An occupied save requires a new choice. The request contains no
permission to replace a flight and cannot reopen the descent planner.
The existing save, recovery and flight adoption paths retire it.

The [confirmation](confirmation.png) explains both possible outcomes.
Everyone sees the same conditional text. This panel does not inspect
the Earth slot. The [end screen](restart.png) explains how to plan
another descent. No archive, sync, backup or simulation code changed.
When integrating, update the Earth Return section of INTERFACES.md to
describe removing the fragment while keeping the pending choice.

## Verification

Both paths now focus [Continue Exploration · Earth](earth-choice.png)
with one world surveyed. Start over remains a separate choice. Both
device slots and their backups match the original snapshots. Continue
opens Earth without the planner. Opening the cleaned URL or a copied
`#fresh-orbit` in a new entry still resumes Sandbox with the Moon targeted.

In a separate 1120 × 750 Chromium check, a simulated pilot had only a
Sandbox save. Reload after **Stay in orbit** opened unedited Earth with
no planner, no Earth save and no restart flag. Selecting Mars retired
the pending request. Reload targeted Mars and both local digests matched
the isolated save API.

The type check, production bundle, scoped ESLint and Prettier checks and
58 Vitest cases passed. All 22 Playwright cases in `m4-flight.spec.ts`
and `earth-return-lesson.spec.ts` passed across Chromium and Linux WebKit.
They included the original survey export after two replacements and
keyboard and touch cancellation. Both engines also passed the Earth
Return control checks at five viewport sizes from 320 × 480 to 1280 × 720.
The source and test files matched the local Git hashes. Deleted the
assigned Boat and confirmed a subsequent lookup returned 404.

The runs used software rendering and disposable guest or simulated account
data. No live sign-in, native Apple hardware or complete landing and
ascent was tested in this follow-up.
