# REVIEW REQUEST AP-R1

## Autopilot

- Uncommitted candidate on branch `t3/autopilot-system`, parent main `0f23f8e1`.
  The reviewer reads the lead's worktree and changes nothing in it.
- Review sandbox `tgu-review-autopilot`, finite lease of two hours.
- Claude Opus 5.5, high effort, read-only.

The owner asked for a complete autopilot. The candidate adds eight
programs: fly to a neighbouring body and enter orbit, circularize, change
altitude, match a plane, coast to an apsis, fly the pilot's burn plan,
descend to a hover over airless ground, and climb back to orbit. A flight
computer asks a program for one leg at a time from the state actually
reached. It coasts under its own time warp, hands burns to the existing
burn guidance and lets steering legs drive attitude and throttle. Any
steering input or Disengage returns control at once. A dialog (key Y, the
HUD and the Maps menu) quotes Δv and time before engaging. The existing
guidance box shows the program while it flies. Ordinary flight still has
no touchdown, so the hover never lands.

Review the real integration for crashes, hangs, leaks, broken physics,
broken play, gate failures, unreadable or overlapping controls and
visible defects against docs/ART_DIRECTION.md. Check the project rules in
AGENTS.md: seeded randomness only, no per-tick allocation in flight paths,
disposal, accessibility, mobile input and visible assists. Keep minor
polish separate. No pixel census or long mutation campaigns.
