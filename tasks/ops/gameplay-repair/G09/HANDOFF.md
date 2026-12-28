# G09 · Field collection and flight after touchdown

> **Later changes**
> Both browsers used I for forward motion and U for left strafe on foot.
> The old climb hint pointed back to an open panel. See the revised
> [landed](../lead/webkit-phone-mission.png) and [climbing](../lead/chromium-phone-climb.png) instructions.

This patch addresses the [Moon walk and climb findings](../../basic-play/HANDOFF.md#5-controls-should-work-where-the-player-needs-them).
It keeps the existing keyboard binding, field log, sampling radius and fuel use.

## Field collection

On foot, **Collect** sends the same sample command as the button. The button
shows the pilot's current binding. The expedition reports when a site is out
of reach, already sampled or missing. Continuing to walk into reach clears
the distance warning. Pause and other panels block collection. The station
still asks the pilot to close controls or depart.

The browser journey lands, accepts Ground truth, walks to a regolith core,
collects once, then restores the autosave on a touch layout. The restored
field log and mission proof both include that sample.

In Chrome, C [explained the limit at 8.7 m](evidence/chrome-out-of-reach.png).
At [1.6 m](evidence/chrome-in-reach.png), pressing C while paused left the
log empty. After resume it [logged the orange glass beads](evidence/chrome-sample.png).
WebKit used [J at 1.5 m](evidence/webkit-in-reach.png) after rebinding.

## Flight guidance

Launch requests a 3 m/s climb. Rate help follows the requested motion so
choosing Zero rates or Settle changes the guidance while the ship responds.
On an airless world the pilot can try **Auto → To orbit** after clearing the
ground. Compare the [phone after scrolling to help](evidence/chrome-phone-climb.png)
and the [wider view at 3.00 m/s](evidence/chrome-climb.png). The active
mission still requires a second sample in this flight. Its separate Mission
label distinguishes that objective from the climb advice. The pilot then
requested [a hover](evidence/chrome-hover.png) and [guided ascent](evidence/chrome-ascent.png).

The [paused climb](evidence/chrome-paused-climb.png) says **Impact risk
without thrust**. After Cut the warning says **Impact risk · Thrust off**.
The flight HUD already passes surface power to the warning when the
landing deck is closed. This patch needs no change to `src/ui/index.ts`.

## Empty tank and Cut

The optional `LandingDisplay.throttleDemand` supplies the slider. The
engine percentage, gauge and forecast still use `throttle`. A pilot who
[holds Space without fuel](evidence/chrome-empty.png) sees full demand,
0.0% output and **No fuel · Thrust off**. Terrain and approach warnings
remain visible. A crash or gear fault keeps priority. The Cut button
clears held input as well as trim so an automatic key repeat cannot
reignite the engine.

## Verification

Boat `bx_z7mbwgby` on the game tree at `28e6e9c2` with this patch.
The local parent `3721129a` adds the repair instructions and task card.

- Production build including TypeScript, changed-file ESLint and Prettier passed.
- 105 Vitest checks passed in landingJourney, actions, play, landingPilot,
  fieldSites and guide.
  These include duplicate collection, a held walking input, pause, station
  approach and berth, saved field evidence and lunar orbit insertion.
- 42 panel and expedition cases passed across Chromium and Linux WebKit,
  including compact touch targets, changes of rate and gear failure.
- Chrome and Linux WebKit passed the guest journey in
  `tests/e2e/field-flight.spec.ts`. Chromium used the button and a simulated
  account for the restore. These captures predate the empty-tank follow-up.
  Set `FIELD_CAPTURE=1` to collect the frames in `artifacts/expansion/field/live`.
- Chrome and Linux WebKit passed the held-Space Cut test and the paused
  hover through rotation, resume and Cut. A separate Boat probe restored
  `tests/fixtures/archive/lunar-approach.txt` with fuel and deltaV set to zero.
  Both browsers showed full demand with zero thrust, kept Cut through
  keyboard repeat, retained manual trim through pause and reported the
  unpowered forecast. The empty-tank screenshot comes from that probe.
- Both browsers repeated the field journey and held-key test on the final
  build. Guided ascent reached 100.0% power. Cut switched to Manual with
  the slider and engine output both at zero.

The browser runs use software rendering and emulated touch. Native Apple
devices, physical controllers and real account sync were outside this check.
