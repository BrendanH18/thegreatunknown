# P29: someone who takes pictures and sends links

Evidence: O9, 24 of its 60 pictures. Source read for camera, links and on-foot messages.

## 1. Answer

The pictures are worth sending. The links only half are: every friend reached the right world, but only the Observatory link and one copied while hovering over the Moon showed the sender's scene. I think the sender would share pictures again and stop trusting links. The change that would help most is to offer the link beside the finished picture and say what it opens.

Photograph on foot is a **fault** on top of an unexplained rule. The rule is deliberate: the camera needs you aboard. The game has a sentence for it, "Board the ship to use its photo camera", but writes it to a line that is hidden while you walk.

## 2. Points

**1. The link doesn't say what it leaves out (judgement).** Docked at Meridian in a red ship, the sender copied a link and read only "Link copied" (`O9/25-dock-link.jpg`). The friend got a pale ship at 400 km and no station (`26-desktop-earth.jpg`). A link copied during a Moon walk opens a ship hovering 25 m up (`58-desktop-moon.jpg`). Only a tooltip explains. Photograph has no link, and Copy link sits under New & saved flights.
*Recommend:* put **Copy link to this place** in the picture preview. After copying, say "Opens a new Sandbox flight at Earth, without your ship or station." **Small.**

**2. Photograph on foot does nothing visible (fault, five of five attempts, three profiles).** The menu closes and the walk goes on (`56-walk-response.jpg`, `57-walk-again.jpg`, `60-phone-walk.jpg`). Cause: `photos.ts:166` sends the sentence to the flight log, `expedition.css:2` hides that log on foot, and the walking panel shows only its own messages. Changing `note` to `refuse` wouldn't help, because `landing.ts` returns before using that hint on foot. "Board the ship to use flight controls" is probably hidden too (source only). Picture 57, astronaut facing ship, is the one I would post.
*Recommend:* show these messages in the walking panel's status line now (**small**). Then allow the photograph (**medium**: it must orbit the astronaut).

**3. The link to another star opens too far away (judgement).** The sender was at 400 km. Both friends started at 8,414 km with "Too far · 0–4000 km" beside Scan (`45-desktop-ross.jpg`, `47-phone-ross.jpg`). Matching the sender's view took one of them about 4 min 20 s of Autopilot. The screen says "World 1", never "Ross 128". By the source, these links usually open about 3.5 radii out. I'd expect a friend to stop here.
*Recommend:* open within scanning range where that is safe, and show "World 1 · Ross 128" on arrival. **Small to medium.**

**4. No picture with engines lit (rule, explained on screen).** Autopilot and planned burns refuse, with a clear message (`12-auto-reply.jpg`, `40-guided-burn.jpg`). Holding thrust fails differently: opening Flights cuts it, so no flame shows (`originals/16-after-thrust.png`). O9 didn't try the B key.
*Recommend:* allow photographs during burns, with the flight paused. **Medium.**

**5. The camera icon isn't the camera (judgement).** O9 pressed Frame first and found no shutter (row 05). Photograph is inside Flights (`06-flights.jpg`).
*Recommend:* a visible Photograph button and a different icon for Frame. **Small.**

## 3. Keep

- Photograph docked, landed, hovering, descending and just after a jump. All worked, and Close resumed the flight.
- `originals/24-meridian.png` and `53-moon.png`: ready to post.
- The Observatory link: same object and caption, then an offer of the lesson. Only zoom and pause are lost.
- The Moon link: named place, clear next step, landed in about 56 s on desktop and phone.
- "Fly here?", which protected a friend's saved walk.
- No save or private world name in any link.

## 4. What I can't tell

- Whether friends open links, or mind that it isn't the sender's flight.
- How a link looks in a chat. By the source, every `/play` link carries the same Earth picture, as AGENTS.md asks.
- Links posted where tags such as `fbclid` are added. By the source, the friend must first press **Open clean link**. Not tested.
- Picture size, saving and sharing on a real phone. The emulated one saved 390 × 844.
