# G72 · Pause during a brisk walk and keep stick input responsive

## Reproduction

At `94ca57b2` on Boat `bx_67bh39ba`, Chromium dispatched no Pause when
the pilot held S and Shift and pressed Escape. Starting from neutral,
holding the left trigger for one poll before moving the stick produced
no walk or docking command. A direct comparison of the shared reader
reproduced the block separately with standard buttons 6, 8, 10, 11, 14
and 15. All six allowed movement after the fix.

## Behaviour

- Shift works with the current Pause and Collect bindings on foot.
  Ctrl, Alt and Meta still suppress these shortcuts. Holding Escape
  cannot immediately resume the walk.
- G56 adds flight command buttons to the reader's movement mask. The
  walking and station decks do not need those commands. An unmapped
  button alone now leaves readiness unchanged, so it cannot take over
  from another pad or block the next movement on a ready pad. A reset,
  invalid sample or lost handover still requires full neutral.
- Holding Collect leaves the finding visible. A second distinct press
  replaces it with “Already sampled” as covered by the landing journey.
  The field log retains the finding and one sample. Duplicate rules and
  save formats are unchanged.

## Evidence and limits

- Production bundle, TypeScript, scoped ESLint and Prettier passed.
- 100 Vitest cases passed across input pads, actions, play, port control
  and landing journeys.
- Chromium, Firefox and WebKit passed 15 focused Playwright cases in
  the walking and station decks, including interrupted movement,
  unmapped buttons, sampling, boarding, braking and station service.
- WebKit passed the guest Moon expedition and three gamepad tests.
  The pilot paused and resumed with Shift held, could not collect
  while paused, used remapped J to collect once, restored the finding
  on a touch layout, boarded and launched. Flight checks covered
  orbital collection, two-pad handover and focus loss.
- Chromium completed the Meridian journey with controller pause and
  resume, docking, service, refit, phone restore and departure using
  the isolated test account.

These runs used simulated standard gamepads and software graphics.
Physical controllers, OS-reserved shortcuts and native Apple hardware
remain unverified.
