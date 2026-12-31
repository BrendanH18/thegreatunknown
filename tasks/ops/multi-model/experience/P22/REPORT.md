# P22 · Flying to the Moon by hand

Pictures and rows (M) are from O2-moon. Its clock ran about 8% slow, so its waits nearly stand.

## 1. Answer

This pilot wanted to plan a Moon flight and land. The game gave them an accurate flight to lunar orbit in 12 minutes, then no course down, and they crashed. Someone at the controls would probably have slowed in time: the delay was real, but the pilot had chosen the fastest descent at Pace 4×, and the game warned about one second before impact. It is good enough to send orbital mechanics players to once points 1 to 3 are fixed. Until then, call it a flight to lunar orbit, not a landing.

## 2. Points

**1. The planner never shows the Moon you are aiming for (judgement).**
- *Meets:* the suggested first burn misses the Moon by 123,800 km. The chart shows neither the Moon nor its orbit, and nothing says that a second burn will close the gap (`08-prediction.jpg`, M09). A real person might stop here, thinking the course is broken.
- *Affects:* this audience first.
- *Recommend:* say "This passes 124,000 km from the Moon. The next burn closes the gap" (**small**). Then draw the Moon's orbit and its position at closest approach (**medium**). This one change would help most.

**2. The course ends where the ship can't land (judgement).**
- *Meets:* 1.627 km/s left in a high orbit. By my calculation, landing from there takes about 2.4. The pilot saw no landing estimate, guessed, and reached Far Lantern with 74.59 kg of fuel to spare (`24-fuel.jpg`, M31–M33).
- *Affects:* everyone who finishes the course and wants to land.
- *Recommend:* after capture, say "Moon orbit reached. Landing needs more fuel. Refuel at Far Lantern first", with a button. **Small.**

**3. The landing panel lets Rate and Pace fly into the ground (judgement).**
- *Meets:* Rate held 10 m/s down at 4×. "Slow descent to 0.5 m/s" appears below 40 m, one real second from impact. Pace drops to 1× only at 4 m, and by my calculation Rate needs about 7 m to stop (`landing-hud.txt`, source). In fairness, "Aim for 0.5 m/s down" showed all the way, and an ordinary computer would have given about 18 s to act.
- *Affects:* anyone who looks away.
- *Recommend:* drop Pace to 1× and warn about 10 game seconds before impact. After the crash, say "Too fast · 10 m/s", not "check speed, drift and tilt". **Small.**

**4. Burns can't be sped up (judgement).**
- *Meets:* three 40 s countdowns and 281 s of thrust held at 1×, nearly 7 of the 12 minutes to orbit (M12–M30).
- *Affects:* everyone. This audience is used to speeding up burns.
- *Recommend:* give Orbit's armed burns the Pace button that landing has. **Medium.**

**5. The landing is black on black (judgement).**
- *Meets:* a dark ship over an invisible Moon. Night view adds only faint contour lines (`28-descent.jpg` to `30-descent-speed.jpg`). The planner didn't show that the site was dark (`27-impact.jpg`).
- *Affects:* anyone choosing their own landing place.
- *Recommend:* shade the night side in the planner, and offer Night view over dark ground. **Medium.**

## 3. Keep

- Forecasts that come true: 6,838 km before and after the correction.
- **Coast and execute next burn**, which stopped about 40 s before each burn. The course still tells pilots to reopen Orbit within 10 s, which this makes unnecessary.
- Freedom to leave the course. The pilot's own two burns worked.
- The free refuel, and "Resume approach" after the crash.

## 4. Can't tell

- Whether this audience enjoys supplied burns or wants to find their own.
- How steering a burn by hand feels. Guidance flew every one.
- **Missing fact:** whether Far Lantern is still within reach after the course's last suggested burn, −250 m/s. If not, the course strands its pilot, and point 2 comes first.

## First round

- **Supports:** draft 2 ("Fly the Moon course yourself"), 4 ("Autosave paused") and 5 (Pace). P04 on the vague crash message, P12 on dark scenes.
- **Weakens:** P04 on overshooting, because armed burns stop warp in time, and on the wrong crash button, because here this flight's own checkpoint came first. P14's pitch "fly to the Moon, land", which by hand needs a refuel.
- **Contradicts:** nothing outright, but the draft's fixes 1 to 4 don't cover points 1 to 3 here.
