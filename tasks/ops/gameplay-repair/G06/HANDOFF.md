# G06 · A shorter wait for a manual burn

> **Later changes**
> The early frames show the original clock and Target label. See the
> [elapsed time check](../G43/HANDOFF.md) and [guided takeover](../lead/choose-hold.png).

Orbit names the initial coast rate on the Execute button when ignition
is more than 90 seconds away and the ship can warp. The selected rate
leaves at least two seconds for the pilot to slow down or abort. A
2,700-second Earth node with 10 m/s prograde offers 1,000×. The default
lesson stays at 1×. Adding a node and loading a save never arm it.

The rate applies once. The existing solver clips the coast 40 simulated
seconds before finite ignition. Steering and main thrust then use the
ordinary continuous 1× guidance ticks. An approach warning or air entry
interrupts the coast and disarms the node. Frame changes, impacts, manual
takeover and Abort retain their existing checks. Execute still flies one
node. Autopilot's **Fly burn plan** remains a separate command.

## Integration

Apply G02 (`411d1b1a`) before running the paused reload case. This change
adds optional `coastRate` and `coasting` to the live planner display only.
The coast has waiting guidance and manual attitude. G02 stores the plan
disarmed. No saved fields change. Shared UI edits cover the Execute label
and the two existing warp controls. Keep G01's lesson and G04's tray edits.

## Checks on Boat bx_4sxhfd69

At `28e6e9c2` with G02 and G06, typechecking, bundling, scoped ESLint and
Prettier passed. All 182 tests across 11 Vitest files passed, including
the lunar course, Autopilot handoffs, a 100,000× brake, actual air entry,
pilot override and single-node ignition. The early Autopilot assertions
expected immediate alignment. They now check the armed coast and handoff
to 1×. The first phone run exposed a stale speed in the log after slowing.
The log now explains when 1× applies and the rate stays live.

Chrome and Linux WebKit passed all eight manual-coast and countdown-save
cases. The paused flight had advanced 1,000 simulated seconds. After reload
Orbit retained the remaining 1,700 seconds and 10 m/s, with 18,000 kg,
1× and no guidance. Chromium passed both manual-coast cases, the lesson
chart and the ordinary short countdown with keyboard takeover. The coast
fixture controls frame timestamps. [Test output](evidence/results.txt)
records the simulation and browser checks.

Chrome captures show [Execute](evidence/execute.png), [coast](evidence/coast.png),
[touch slowdown](evidence/slowed.png) and [alignment](evidence/align.png).
Native Apple devices and the full integrated repair build remain untested here.
