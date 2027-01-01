# P01 · The homepage and its promise

## 1. Answer

Yes, the page makes someone want to play, and the first view in flight matches the hero picture. The game keeps only part of the promise early on: one flight reached another star in under 11 minutes, but in 21 minutes across two flights nobody steered, reached the Moon, landed, walked or docked. The page sells hands-on flying. The first session is mostly menus, countdowns and Autopilot.

## 2. Five points

**1. “Take the controls”, but the first flight never asks you to (judgement).**
The lesson is scan, collect, fill in a planner, then wait about 60 game seconds for an automatic one-second burn. It warns “Steering cancels the burn” (A17–A22, `O2/21-waiting.jpg`). The second flight handed over to Autopilot (B10–B22). Neither pilot used steering or throttle.
*Affects:* both visitors, especially the one from the forum.
*Recommend:* open the lesson with 20 to 30 seconds of turning the ship and firing the engines by hand. *Effort:* medium.

**2. The best pictures are far away, and the page offers no way to them (judgement).**
Neither pilot reached the pictured Moonwalk, docking, Earth return, Jupiter or Saturn. On the Moon route, the departure burn was still running at ten minutes. An ordinary computer would finish it about 8½ minutes after opening the page (my estimate). Capture, descent and the walk follow. The features have no launch links (`O2/03-walk-dock.jpg`).
*Affects:* both visitors.
*Recommend:* add text links beside the features: “Try a Moon landing”, “See Saturn”, “Open the Observatory”. README already publishes such `/play` links. Keep the pictures unlinked, per AGENTS.md. *Effort:* small.

**3. The boldest promise is almost the nearest, and nobody says so (judgement).**
“Unlock your first jump to another star” sounds distant. One scan and one dust collection pay 4 data and 2 resources. The drive costs 2 and 1 (`O2/47-upgrades.jpg`). Both pilots could afford it within 90 seconds of opening the page (A12, B04). The objective said “Target the Moon”. The first pilot found the drive through the saves screen (A27–A28). The second never bought it. Arrival was a beige world with “No target” (`O2/55-minute-10.jpg`).
*Affects:* the space-game fan.
*Recommend:* after the lesson, offer two goals: “Fly to the Moon” or “Jump to another star”. On the page, say the jump can come in your first session. Select a target on arrival. *Effort:* medium, small for the copy.

**4. The recommended lesson closes off the hero's own offer (fault in wording, judgement on design).**
The hero says “Time your burns to reach the Moon”. The lesson's last step says “The manual Moon course needs a fresh flight. Return to decline.” (`O2/17-review.jpg`). The operator couldn't tell whether Autopilot could still go (A16). It could.
*Affects:* new pilots who do as they're told.
*Recommend:* let the manual course start from the lesson's orbit. Until then, say “Autopilot can still take you to the Moon after this burn.” *Effort:* small for wording, medium for the course.

**5. Below the hero, the page shows menus and leaves out reassurance (fault and judgement).**
Three of six feature pictures are panels, and the first is a planner reading “5605.683333333582” (`O2/02-planner.jpg`). “Return to a world you named” shows Earth, renamed, 22.6 seconds after discovery (`O2/05-star-missions.jpg`). “No installation required” is in the HTML, but the page's script always replaces it (source: `home-session.js`; `O2/08-footer.jpg`). Nothing by the first button mentions playing without an account.
*Affects:* the ten-second visitor.
*Recommend:* put the Moonwalk first, use a real distant world for the mission picture, and write “No install. No account needed.” under the hero button. *Effort:* small.

## 3. Keep

- The hero: one ship, one sentence, one obvious button.
- The hero's match with the first flight view (`O2/01-play-now.jpg`, `O2/11-earth.jpg`).
- The single, skippable briefing.
- The black hole section and plain feature copy.
- The daylight departure burn (`O2/68-firing.jpg`).

## 4. What I can't tell

- Whether real visitors click, scroll or leave, or find the countdowns tense or dull.
- How motion, sound or a phone changes the first minute.
- **Missing fact:** real time from “Play now” to the first Moon footprint on an ordinary computer. Under 15 minutes would soften point 2.
