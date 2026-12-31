# P04 · After a mistake

## 1. Answer

Mostly yes. Every mistake was recoverable, usually within about a minute, so few would quit over the cost. The game explains planning mistakes well, but after flying mistakes it often gives only the result or says nothing.

| Mistake | Noticed | Cause given | Next step shown | Cost | Likely reaction |
|---|---|---|---|---|---|
| Wrong burn, planned | 1 s | Yes | Yes | Nothing | Learn |
| Early thrust | Never | No | Old burn only | 93 kg | Shrug |
| Missed ignition | At once | No | Yes | 13 s, new countdown | Learn slowly |
| Overshoot, phone | Never | No | No | About 1 min | Shrug |
| Overshoot, desktop | Never | No | Yes | Nothing | Laugh |
| Crash | While falling | Vaguely | Yes | 7 s | Laugh, retry |
| Low fuel | Never | No | No | 75 s, Sandbox | Quit, if Exploration |
| Closed panel | 1 s | Not needed | Yes | 5–7 s | Learn |
| Left alone | Never | No | No | 13 game min, or 3,246 kg under thrust | Shrug |
| Autopilot confusion | Never | Partly | Wait | Minutes | Doubt |

## 2. Points

**1. Warp skips what you were waiting for (judgement).** Every first manual coast overshot (O3 rows 20 and 46, O2 A35). At 1000×, half an orbit takes under 3 s. On desktop, “Coasting on Kepler orbits” replaced the mission's angle counter (`O2/38-overshot.jpg`). On the phone, nothing said the peak had passed (`O3/26-missed-ap.jpg`). Affects everyone after the lesson. Drop to 1× when a mission reading is ready and keep its counter visible. After the lesson, offer Autopilot's existing “Coast to → Apoapsis”. Small to medium.

**2. The crash screen blurs the cause and favours the wrong button (judgement).** “Hard landing · check speed, drift and tilt” followed a straight, upright fall. The gold “Load save” opens the Earth flight, with “Try again” second (`O3/35-crash.jpg`, `O3/53-wk-crash.jpg`). Affects first landers with no Sandbox save. Say “Too fast · 10 m/s, engines off”, and make “Try again” gold unless this flight has its own save. Small.

**3. The lesson ignores what the pilot did (fault, both browsers).** In Chromium, early thrust added 16 m/s, more than the lesson's 10. The card still said “Nothing is armed” (`O3/13-early.jpg`), and “Before” became 459.8 km without comment (`O3/14-changed.jpg`). “Missed ignition” doesn't say that Execute was never pressed (`O3/15-missed.jpg`). Affects curious beginners. Say “You fired early. Your high point is already 459.8 km” and “This burn wasn't armed. Execute arms it”. Small.

**4. Fuel runs low silently on a climb (fault, seen once, source agrees).** At 240.9 km the ship was above lunar escape speed, by my calculation, while the panel said “Clear site” (`O3/63-level.jpg`). At 934 kg, fuel was still plain white text (`O3/64-low.jpg`). Affects anyone launching by hand. Warn “Leaving Moon · Cut to save fuel”, then at low fuel link Autopilot or Service. Medium.

**5. Autopilot doesn't explain its waits or handover (judgement).** The Moon plan says “T+ 10 d 05 h” with no reason or real duration (`O2/60-moon-plan.jpg`). Expect about 6 real minutes before the ship finishes leaving Earth. “Autosave paused” looks like a fault until you open Flights (`O2/68-firing.jpg`, `O2/70-safe-save.jpg`). Disengaging a hover says “falling from 500 m” but not how to stop (O3 row 86). Affects anyone following “Target the Moon”. Show real time beside Engage, write “Saves after this burn”, and open Landing controls on handover. Small to medium.

## 3. Keep

- The wrong-burn correction, with cause and one-tap fix (`O3/09-impact.jpg`).
- “Fast descent · Rate to brake”. Following it saved the ship (`O3/55-wk-braked.jpg`).
- “Try again” over the same site within 7 s.
- Warp slowing before a planned burn.

## 4. Can't tell

- Whether people notice overshooting.
- What low fuel costs in Exploration. Untested, and it could move point 4 to first.
- What a hidden phone app does. Tab-switch tests still reported “visible”. In source, hidden pages stop the clock.
