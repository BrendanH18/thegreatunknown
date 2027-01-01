# F5 review · `2c2913e7`

**Approve with small corrections.** No harm to saves, rewards, physics or Autopilot found.

## Corrections

1. **Escape is silent with the Moon as target** (`src/game/guide.ts:188`). In the game, one run each: the same ship escaping Earth, Space held. Target Earth: "Leaving Earth · Cut engine". Target Moon: no warning, then "Too fast for the tug". After the Earth survey the game itself says "Target the Moon". Callisto from Jupiter is silent too. Leaving Earth doesn't serve the Moon.
   *Smallest change:* on line 188 also require `target.body.parentId !== primary.body.id`. On line 199 use 2 s instead of 5 for such a target. Tried: it warns 2.0 s before the tow is lost, with apoapsis at 455,000 km, already past the Moon. Targets Jupiter (from Earth) and Earth (from the Moon) stay silent. The existing tests pass with it, so add a case for it.
2. **Low fuel swallows a refusal** (`src/ui/index.ts:243`). Hovering in Rate over Enceladus, deck closed, 1,500 kg: choose a heading hold. Before F5: "Landing controls active · Heading holds off". Now there is no text.
   *Smallest change:* `session.messageIsStatus && (critical || (fuel && !session.message.includes('Heading holds off')))`. Tried: the refusal returns for its 4 s.

## Checked

- Warning 5.0 s before the tow is lost at Earth, Moon, Mars, Jupiter and Saturn, engine 3 at the first three, and once off the velocity direction (Moon). A Moon orbit already near escape gets 0.8 s.
- Empty-tank words against the tug's own answer: 112 states, 8 worlds, no false one. On a phone, tow, saved flights and Sandbox refuelling all worked.
- **Earlier checkpoint** clicks the menu's own button and opens the same confirmation, plus a true line that open station controls pause autosave. After another tab replaced the save, the button was gone.
- 18,000 kg is every ship's tank. No flicker while thrusting: the line follows the throttle, without sound. `fuelWarning` costs 75 ns per HUD sample.
- With F5 undone, 6 new or changed tests fail. Chromium 19 and WebKit 4 related cases pass, and the main typecheck.

## Suspicions

- The warning disappears once the tow is lost, though the engine still fires. A pilot may think it's solved.
- A leftover burn in the plan also silences it (source only).

## Not tested

Signed-in pilots, a checkpoint deleted in storage, Observatory, Photo mode, on foot, Earth Return, physical phones.
