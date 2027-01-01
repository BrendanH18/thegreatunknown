# P02 · What a new pilot understands after five minutes

[SCREENS.md](SCREENS.md) goes screen by screen. Pictures are in `O2/`. All five points are design judgements. What people would believe is my prediction.

## 1. Answer

After five minutes a new pilot knows which buttons to press, but not what happened to the ship. With the tutorial, they probably believe they are now 35 km higher, although the altitude still reads 400.0 km. Without it, they probably believe they have left for the Moon, although they are still circling Earth. Neither was told why the ship moves with its engines off, or asked to fly it.

## 2. Points

**1. The lesson's result can't be seen.**
- **Meets:** a one-minute countdown, a one-second burn, then "Apoapsis raised by 35.4 km" beside an altitude of 400.0 km. "Compare the two orbits" shows one ring, because the change is about one pixel at that scale. Adding the burn also turns the map, so the ship seems to jump across Earth and loses its label.
- **Evidence:** `15-draft.jpg`, `16-minute-1.jpg`, `23-burn.jpg`, `24-measured.jpg`.
- **Affects:** everyone who takes the tutorial.
- **Recommend:** after the burn, say "You're still at 400 km. You'll reach 435 km on the far side of Earth in about 46 minutes" (my calculation), with a button that speeds up time to get there. The altitude already climbs under time warp (`39-slow.jpg`, 426.0 km). Keep the ship labelled and the map still.
- **Effort:** medium.

**2. Nobody explains an orbit.**
- **Meets:** 7.673 km/s at 0% throttle, then "Prograde means forward along your orbit". The lesson never says what an orbit is, and `src/game/tutorial.ts` has no such line.
- **Evidence:** `09-briefing.jpg`, `11-earth.jpg`, `14-planner.jpg`.
- **Affects:** anyone new to spaceflight, in both flights.
- **Recommend:** on the first flight screen, say "Your engines are off. You're moving so fast that you keep falling around Earth instead of into it." Say "highest point" first and "apoapsis" second.
- **Effort:** small.

**3. The Moon trip looks as if it has already left.**
- **Meets:** a plan that leaves in "10 d 05 h", with no playing time. After Engage, the panel says "Leave Earth · Coasting" and Earth is out of view. About a minute later the ship is still at 400.0 km, waiting to fire.
- **Evidence:** `60-moon-plan.jpg`, `62-departure.jpg` to `67-solo-minute-5.jpg`; B08.
- **Affects:** anyone who follows the Moon objective.
- **Recommend:** show the playing time and the reason for the wait. Say "Circling Earth until it's time to leave", and "Leaving Earth" only when the engines fire.
- **Effort:** small.

**4. The pilot never flies.**
- **Meets:** the homepage promises "Take the controls" and "Learn the controls above Earth". The tutorial teaches Scan, Collect and a planning form. Its only word on steering is "Steering cancels the burn".
- **Evidence:** `01-play-now.jpg`, `07-starts.jpg`, `18-armed.jpg`.
- **Affects:** everyone, most of all people who came for the ship in the picture.
- **Recommend:** start with a few seconds of turning the ship, before Scan. It would also show that turning doesn't change where the ship is going.
- **Effort:** medium.

**5. Normal events read as warnings.**
- **Meets:** the first reward says "Unsaved", just after the briefing promised automatic saving. The burn step says "The manual Moon course needs a fresh flight. Return to decline", which sounds like losing the Moon. "Autosave paused" stays up while the Moon burn is prepared.
- **Evidence:** `12-scan.jpg`, `13-dust.jpg`, `17-review.jpg`, `64-align.jpg`; A12, A16.
- **Affects:** everyone, cautious players most.
- **Recommend:** show "Saving…" then "Saved". Say "Autopilot can still take you to the Moon after this burn". During burns, say "Saves again after this burn".
- **Effort:** small.

## 3. Keep

- Three numbered steps, one gold outline at a time, and "Use 10 m/s".
- "This previews the burn without using fuel."
- Choosing the Moon immediately shows the next step.
- "Moon is behind Earth", a plain answer to a real question.

## 4. Can't tell without real people

- Whether they notice the unchanged altitude or just trust "Lesson complete".
- Whether they read the tips.
- Whether not understanding bothers them while the view is this good.
