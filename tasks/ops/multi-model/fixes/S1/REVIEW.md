# S1 · Combined review of `16a8e978`

**Approve with small corrections.** Both change words only. I found no harm to
saves, physics or Autopilot, and no merge that changed meaning.

## Corrections

1. **A crash with an unsaved survey still says "Land under control".**
   `src/flight/flightProgress.ts:682`. Moon landing link, F to scan, X, crash,
   **New flight**: "Rewards unsaved · Land under control on clear ground or fly
   back to open space". Seen in Chromium and WebKit. The old code said it
   too, but `db7d3c8e` meant to fix this menu. Move the `endCause` line above
   `if (rewardGeneration)`. Tried: it reads "Flight ended · Autosave stopped" and
   the 129 save tests pass. Add a test with a reward.
2. **The turn refusal can cost the Moon course (F2 with F3).**
   `src/flight/planning.ts:29`. Hold retrograde, coast to the first burn, open
   Orbit 16 s after the alert: "increase T+ for Burn 1 and choose Update burn".
   Moving it 5 or 10 s closes the course for good: 12,200 kg spent, "no longer
   matches the course", no Autopilot hint. Real flight code, 3 of 3.
   Up to 14 s, or from the starting attitude, it arms. For this one burn say
   "Not enough time to turn · Clear all burns, then check Moon course". Cleared,
   the card offers Autopilot with 17,997 kg left. The second burn survives a
   120 s delay. This also makes `INTERFACES.md:915` true.

## Checked

- Undoing each of six lead commits fails its tests. `2e4cd64e` I checked in the
  game: **Try again** kept its gold, place and focus, in both browsers.
- Turn check, 260 random attitudes: no slow ship was told it spins too fast.
  The spin message is in view at 320 × 568 and 844 × 390.
- Escape warning with a moon as target: 2.0 s before the tow is lost at Earth
  (engines 0 and 3), Mars and Saturn.
- Save line on seven low passes. **Earlier checkpoint** from the station, and back,
  at 390 and 844.
- Tagged links beside an Earth save and over a Sandbox save.
- README and DECISIONS match the build.

## Outside these fixes

Older fault: the gold **Recover** button's second line, which names the flight, is pale on
gold, almost unreadable (`src/ui/flightMenu.css:26`).

Preference: flown by hand, the course's first burn shows "Leaving Earth" about
1 s before it would end.

## Not tested

The full suite, accounts, real devices, Jupiter's warning.
