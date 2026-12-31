# The game through a player's eyes · DRAFT

31 December 2026. Combined build `1a58800e`. Recommendations only.

## Verdict

**Ready to show to people who like orbital mechanics, after a few small fixes
(1 to 4 below) and one check each on a real computer and a real phone.** The
first view, the burn that lands within 20 cm of its forecast and the Moon
landing with its walk and delivery are worth telling a friend about. Hold the
wider pitch to sightseers and phone players until waiting (5) and sameness (7)
are better.

The pull is strong for about 40 minutes and then weakens. Most of what would
carry it is already in the game, but hidden or unnamed.

## Most valuable changes

Judgement unless marked. "Rn" are reviewers who reached the point on their own.

| # | What a player meets | Change | Effort | Reviewers |
| --- | --- | --- | --- | --- |
| 1 | The best short scene, a Moon landing, is five taps deep. On a phone, a hover, a crash, a retry, a landing, a walk and a sample took under three minutes. | Link **Try a Moon landing** from the homepage's Moonwalk section and the end of the lesson. | Small | P01 P05 P14 |
| 2 | "Take the controls" leads to a lesson that never asks for them. It ends by saying the manual Moon course "needs a fresh flight", then offers Autopilot. | Start with a few seconds of turning the ship. End with **Fly the Moon course yourself**. Say that Autopilot still works after the burn. | Small to medium | P01 P02 P03 P14 |
| 3 | After "Apoapsis raised by 35.4 km" the altitude still reads 400.0 km. Both phone runs then warped past the high point. | After the burn, offer the existing **Coast to → Apoapsis** as one button and say what will happen. It also teaches time warp. | Small to medium | P02 P03 P04 P05 |
| 4 | Normal events read as trouble: "Rewards unsaved" after a promise to save, "Autosave paused" for a whole burn. | "Saving…", "Saves after this burn". Keep amber for real risk. | Small | P02 P03 P04 P12 |
| 5 | In the long flight 69% of play was waiting. About 26 minutes were Autopilot countdowns and burns that can't be sped up. | Offer the landing panel's **Pace** in Autopilot. Show the real minutes beside Engage and count the burn down. | Medium | P04 P08 P14 |
| 6 | The objective stops at "Survey complete · Explore another world" after 39 minutes. A filed report shows no next job. Better offers exist elsewhere and unlock without a word. | One named next goal at a time. Under each filed report, two or three next jobs, one of them elsewhere, and the merit to the next rank. | Medium | P06 P07 P10 P11 |
| 7 | All eight arrivals at new stars show the same tan world. Generated rock has one colour, and a jump always picks the first suitable planet. | Four or five looks from temperature and density. Let the pilot choose the arrival planet. Until then, suggest varied systems first. | Medium | P09 P11 P12 P14 |
| 8 | Landing, walking and delivering a sample pays 5 merit and nothing to spend. A jump and two key presses pay 8. After the last purchase, 17 data and 8 resources lay unused. | Pay resources for samples and more merit for landings. Let better engines bring refused worlds into reach. | Medium | P06 P07 P11 |
| 9 | A return after a break says "Coast · 28° of 45°", with no mission. The homepage doesn't say where the ship is. | A short recap on resume. One line by **Continue playing**. | Small to medium | P10 |
| 10 | Photograph is hidden in a menu and refuses on foot and on Autopilot. | Put it beside Frame, allow both, and offer it at the first landing. | Small to medium | P12 |

## Faults to fix with them

Reproducible in the captures or the source. All small.

- The lesson ignores a pilot who fires early. The orbit rose to 459.8 km and
  the card went on as if nothing had happened.
- "Duration" stays at 317.5 s through the whole burn.
- A climb by hand past lunar escape speed gives no warning, and 5% fuel is
  still plain white text. Seen once, in Sandbox.
- After a crash in Moon practice the gold button loads the Earth flight.
  **Try again** comes second.
- On phones in Chromium, the free planner draws Earth as an oval under "True
  radii". Its burn sliders move about 100 m/s for each pixel.
- The homepage's "No installation required" is always replaced by its script.
- The heat shield says "no refill", but stations restore it for free.

## Keep

- The hero picture and the first view that matches it.
- One step at a time with the real control outlined, and a forecast that the
  flight then meets.
- Quick recovery: a wrong burn is explained and fixed in one tap, and a crash
  is retried within seven seconds.
- Special delivery: station, landing, walk and rank in one job.
- Resume. Pilots flew on within half a minute, and separate flights stayed
  exactly as they were.
- The Observatory, the docking view, hull colours and naming worlds.
- Pace, and warp that slows down before events.

## The long session

No slowdown showed in 65 minutes. The page held more elements after four jumps,
so the lead ran ten jumps between two stars with memory cleaned up after each.
Page elements and listeners came back to the same count every time. Memory grew
by about 0.3 MB a jump, too little to notice in a session. Ten jumps can't show
where that memory goes. See [the readings](jumps/result.txt).

PENDING: manual Moon course. PENDING: Mars.

## Untested ideas

- Come back paused after leaving the app.
- Let the journal and the mission board stay open during Autopilot's waits.
- One reachable exotic destination as a late reward.
- Jump range that grows with the drive.
- A one-page lesson guide for teachers.

## What only people can answer

- Whether beginners understand what the lesson showed them.
- Where boredom starts, and whether sound changes it.
- Whether anyone comes back the next day, or posts a picture.
- Steering by hand on a real phone, turning a real iPhone, and frame rate on
  real graphics cards.

## Coverage

PENDING
