# G56 · Collect from a gamepad and during a brisk walk

## Reproduction

On Boat `bx_wf754sme`, the original input code at `f4ce47a7` reproduced
all three problems with a simulated standard controller.

- Chrome dispatched Scan on South but no Collect on button 8. On the
  Moon, Shift+C with Brisk active left Collect sample enabled and the
  site uncollected.
- In Chromium the flight log read **Board the ship to use flight controls**
  when the pilot pressed the sticks and triggers during a walk. The log
  behind the deck returned to the objective after the alert timed out.
  Check the text while the pad is still active.

## Controls to recheck

- In Earth orbit, hold South through the scan. The HUD offers Collect.
  Back / Select (standard button 8) collects dust for two resources.
  A held button through Pause requires release and a fresh press.
  Shift+C in orbit still leaves the sample untouched.
- On foot, D-pad down collects a reachable sample or boards within range.
  Back / Select has no walking action. Start / Menu and the north button
  retain Pause and the orbit map. Flight controls rearm from neutral on
  boarding. See [Settings → Gamepad](gamepad-settings.png).
- Hold Shift for Brisk and use the current Collect key. The existing
  sample command checks reach and pause. Auto-repeat must leave the
  finding visible, with one sample in the field log after restore.

The optional callback from `play.ts` to `createInput` reads the live walk,
including during Pause when the deck is hidden. The field log, settings
format, save formats and shared action contracts are unchanged.

## Verification

- Production bundle, TypeScript, scoped ESLint and Prettier passed.
- 94 Vitest cases passed across input pads, actions, play and landing journeys.
- Chromium passed all 10 cases in `gamepad.spec.ts` and `landing-holds.spec.ts`.
  This included the two-pad handover, interrupted flight focus, lunar hover,
  manual trim, pause and touch controls.
- Chromium and WebKit both passed the expedition panel test for pad
  movement, target selection, sampling, boarding and rearming after pause.
- The Chromium field journey collected by button, restored the simulated
  account on a touch layout, boarded and launched.
- Chrome and WebKit passed the neutral pad and Earth orbit tests. Both
  completed the guest Moon walk through Start to pause, blocked sampling,
  resume, a held Shift with a repeated Collect keydown, one finding,
  touch restore, boarding and powered ascent. Chrome used C and WebKit
  used a remapped J. Brisk was active during collection after stopping
  in range. The existing simulation covers collection input mid-stride.
- The gamepad panel fit at 1140 × 1100. At 390 × 844 it scrolled vertically
  with the buttons and walking instructions inside the available width.

These runs use software graphics and the browser Gamepad API with a
simulated pad. Physical controllers, native Apple devices and live account
sync remain unverified.
