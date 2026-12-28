# Gameplay repairs · 28 December 2026 UTC

Start at `28e6e9c2`. Fix the failures in the [combined review](basic-play/HANDOFF.md).
Test what a pilot can see and what survives relaunch. Preserve old saves,
explicit choices, manual flight, independent modes and real fuel costs.
The stopped dependency snapshot for this pass is `bx_ezaxeurz`.
Each assignment has an isolated checkout, a finite Boat lease and a
handoff under `tasks/ops/gameplay-repair`. The lead integrates shared
files and sends each change through independent Claude review.

## Behaviour to verify

* Fly a stock Moon survey, return, buy the drive and jump. Show the
  true cost of a transfer and a way forward even for a depleted save.
* Save a survey and sample during a countdown. Load the plan disarmed.
  Never resume ignition, override stale saves or discard a conflicting copy.
* Credit a successful lesson burn after a reading delay. Show how to
  correct the wrong sign, missed time and an interrupted attempt.
* Respect an explicit flight choice on first launch and refresh. Explain
  local-only resume and preserve other devices' saves.
* Help the pilot stop a rotation by touch and pad. Recover keyboard
  focus, collect on foot and offer the right advice during ascent.
* Inspect representative desktop and touch views, the earlier edge
  cases and the complete diff including tests on the integrated build.
