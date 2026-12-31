# D12 · The phone held upright

Read: P05, P04, O3's captures and the source. Nothing was run. Sizes marked ≈
come from the CSS or from measuring pictures, and need checking in a browser.

## 1. What the player sees

**Landing.** The panel shrinks from 316 to 243 px at 390 × 844, and the line
above it folds when it has nothing to say. The ground below the feet grows from
about 60 to 160 px. Cut never moves, whatever the message.

**Flight.** Time warp, Controls and Maps sit in one row at the bottom, with Scan
and Frame just above.

**Planner.** Each burn direction has **−10 −1 +1 +10** in place of a slider that
moves about 110 m/s per pixel. Earth is round.

Desktop and landscape keep their layout.

### Landing, 390 × 844, Rate assist

```text
y
4    +------------------------------------------------+
     | logo   View Recentre Maps Flights Settings  || |  44, unchanged
52   |            «  TIME WARP 1×  »           (snd)  |  44, unchanged
96   +------------------------------------------------+
     |                                                |
     |                     ship                       |  open view, 96 to 602
350  |             centre of the ship                 |  (was 96 to 478)
     |                                                |
443  |                   feet ≈443                    |
     |                                                |
552  | [Land to autosave]               [ Controls ]  |  chip 20, button 88 × 44
602  +------------------------------------------------+
     | Moon             |  Mark  |  Cut  |   ×        |  47  keys 44
     | RATE ASSIST  v   |        |       |            |
649  +------------------------------------------------+
     | PAD GAP 25.0 m    DOWN 0.00     DRIFT 0.00     |  35  \
     | To land · choose Settle −0.5 below             |  36   > fixed 88
     | (second line: mission, or a long warning)      |      /
     | Throttle 16%   Fuel 17996 kg   ✓ Clear site    |  17 /
737  +------------------------------------------------+
     |  Manual   |   Level   |   Rate    |   Auto v   |  46  keys 44
783  +------------------------------------------------+
     | Settle −0.5   |  Zero rates    |   Pace 1×     |  50  keys 44
833  |                                        More ↓  |  11 foot, as repaired
844  +------------------------------------------------+
```

In Manual and Level the last row becomes
`[Set hover 72] [− 44] [slider ≈190] [+ 44]`, so thrust stays on the screen.

### Landing, 360 × 640 with browser bars

I assume a 360 × 560 page: 640 less a 24 px status bar and a 56 px address bar.

```text
y
4    +--------------------------------------------+
     | View Recentre Maps Flights Settings     || |  44
52   |          «  TIME WARP 1×  »         (snd)  |  44
96   +--------------------------------------------+
     |                    ship                    |  open view, 96 to 365
232  |            centre of the ship              |  (was 96 to 298)
315  | [Land to autosave]           [ Controls ]  |  chip 20, button 88 × 44
365  +--------------------------------------------+
     | Moon · RATE ASSIST v | Mark | Cut |  ×     |  47
412  +--------------------------------------------+
     | PAD GAP 25.0   DOWN 0.00   DRIFT 0.00      |  35 \
     | Low fuel · Settle −0.5 now                 |  36  > fixed 88
     | Throttle 16%  Fuel 900 kg  ✓ Clear site    |  17 /
500  +--------------------------------------------+
     | Manual | Level | Rate | Settle −0.5 | Auto |  49  keys 44, order as now
549  |                                    More ↓  |  11 foot
560  +--------------------------------------------+
```

Zero rates, Pace and the axes stay one page down under **More ↓**, as now. Pages
under 550 px high keep today's panel and gain only the folded line.

### Flight, 390 × 844, coasting

```text
y
4    +------------------------------------------------+
     | logo   View  Recentre  Flights  Settings    || |  44
52   | Coasting on Kepler orbits              (snd)   |  message or lesson
96   +------------------------------------------------+
     |                                                |
     |                  open view                     |
     |                                                |
640  | [ one next step, full width, only when due ]   |  44, kept for D03
692  |  EARTH · MANUAL           Earth  v    [Frame]  |  44
     |  ALTITUDE   417.5 km                           |
     |  SPEED      7.680 km/s   [ Inspect · 288 K  ]  |  44
     |  THR 0%     FUEL 17850                         |
784  +------------------------------------------------+
792  | [ « ][ 1000× ][ » ]     [ Controls ]  [ Maps ] |  44
     |   48     72     48           96          56    |
836  +------------------------------------------------+  8 + safe area below
```

Controls open: the keys stand at y 496 to 684, 75 px lower than now, with Cut
bottom left and Thrust bottom right as today.

### Flight, 360 × 560

```text
y
4    +--------------------------------------------+
     | View  Recentre  Flights  Settings       || |  44
52   | message or lesson                   (snd)  |
     |                 open view                  |
408  |  EARTH · MANUAL         Earth v    [Frame] |  44
     |  ALT 417.5 km                              |
     |  SPEED 7.680 km/s      [ Inspect 288 K ]   |  44
     |  THR 0%  FUEL 17850                        |
500  +--------------------------------------------+
508  | [ « ][ 10× ][ » ]    [ Controls ]  [ Maps ]|  44
     |   44    60    44          92          56   |
552  +--------------------------------------------+
```

Controls open: keys at y 212 to 400.

### Planner row

```text
390:  Prograde 60 | −10 48 | −1 44 | [   10 ] 88 | +1 44 | +10 48 |  gaps 6
360:  Prograde 58 | −10 44 | −1 44 | [   10 ] 84 | +1 44 | +10 44 |  gaps 4
```

### What moves, shrinks, folds or goes

| Item | Change |
| --- | --- |
| Time warp, Controls, Maps | Move to the bottom row in flight. Warp and Maps stay on top while the landing panel is open. |
| Temperature, shield, hull | Fold away in cold vacuum with a whole hull. Return in air, heat or damage. |
| Tilt and slope | Fold. Tilt takes Throttle's place, in amber, from 5°. |
| Hover figure and gauge | Fold in Rate. Shown beside the slider in Manual and Level. |
| Speed axes and their slider | Fold under **More ↓**. Advice that names them scrolls to them. |
| To centre and Height | Go when the target is the world you orbit, because Altitude says it. |
| Δv sliders | Go, on upright phones. |

**Always in view.** Landing: Cut, Rate, Auto, Settle, Controls, Pause, the speeds,
fuel and warnings, and Zero rates from 700 px of height. Flight: Controls (with
its own Cut), Pause, and Abort or Disengage where they are now.

## 2. The smallest version

1. **Panel.** Cap the height, fix the message space at two lines, fold the strip,
   and lower the camera's aim. Small to medium.
2. **Planner.** Step buttons and a round Earth. Small.
3. **Bottom row.** Medium. Do it after D03.

Leave out a new panel component, swipes, left-handed layouts and landscape.

## 3. Where it goes

- `src/ui/hud.css:73` `--deck-height` becomes `min(37dvh, 238px)`, and 190 px
  below 700 px of height. Controls and the steering keys already
  hang from it.
- `src/ui/landing.css`: `--available` follows the same number. Readings get a
  fixed 88 px, which the present `− 144px` and `− 96px` limits leave.
- `src/ui/landing.ts`: put the site on the fuel line, and let `revealChoice` show
  the axes on every upright phone. It now runs only below 700 px.
- `src/ui/entry.ts` already sets a `vacuum` class. Also require a whole hull.
- `src/flight/arrival.ts:212`: aim 0.23 → about 0.17.
- `src/ui/index.ts` `placeCoastWarp`, `compact.css`, `flightSpace.css`: bottom row.
- `src/ui/orbit.ts:83` for the steps. They must keep typed decimals and respect
  the Δv limit. `number.stepUp()` fails with `step="any"`.
- `src/ui/chartSurface.ts`: redraw when the canvas changes size. Add
  `object-fit: contain`, so that a late redraw can never look oval.

**The oval.** The chart was drawn about 210 px high and shown at 143 (`O3/24`).
The source doesn't show why Chromium keeps the old drawing. Reproduce it first.

No saves, cloud data or shared types change.

## 4. What could go wrong

- **It breaks a rule in INTERFACES.md:** "move the controls next to the countdown
  during coasting or planning at widths up to 470 CSS pixels". Upright, warp
  would stay in the bottom row. Update the rule and its tests together.
- **Wrong taps.** While a burn hides warp, leave its space empty. Never put Abort
  there.
- **Promises to keep** (DECISIONS.md): "A second tap on Rate must not command a
  descent." "Keep low fuel and the next safe action together above the landing
  controls." "Keep 44 px steering keys… stationary on short phones."
- **The recent repairs.** Keep the 11 px foot, **More ↓** as a tag that takes no
  space and catches presses, Cut on contact, and advice that names only buttons
  on the screen.
- **The biggest risk:** the phone CSS has many exceptions by size, above all in
  the cockpit. Moving the row can cover a control at a size nobody opened.

## 5. How to know that it worked

- Extend `landing-controls.spec.ts`, `control-tray.spec.ts` and
  `landing-deck/panel.pw.ts` at 390 × 844, 360 × 560, 320 × 480 and with safe
  areas: keys at least 44 px and reachable, Cut in one place under any warning.
- Feet at least 120 px above the panel at 390 × 844, from hover to touchdown.
- Bitmap and box have the same proportions after the lesson closes, in all
  browsers. **+10** once gives exactly 10.
- The low fuel, sound and Autopilot suites still pass.
- **Watch a person** land upright on a real phone in a browser tab, one-handed.
  Do they turn the phone or drag the view? Do they find East and North on rough
  ground?

## 6. Whether to do it

**Yes to the panel and the planner.** The evidence is clear (O3 row 87, `O3/09`,
`O3/24`).

**The bottom row can wait.** Both phone runs missed the high point because half an
orbit passes in under three seconds at 1,000×. Moving the arrows won't fix that.
D03's coast button should. An emulator has no thumb, so check the reach on a real
phone before paying for this part.
