# P05 · Does the touch version stand up as a game of its own?

Pictures are O3 unless marked. "Source" marks what I read in code.

## 1. Answer

Partly. Planning, menus and the Moon walk are properly laid out for a phone, but flying is still the desktop game: small readouts sit under the thumbs and the most-used buttons are at the top. Landscape is better for flying, portrait for planning and walking. I would play the Moon landing on a bus for ten minutes, but not the orbit game that a new pilot is sent to.

## 2. Most valuable changes

**1. Put "Coast to highest point" under the thumb.** *Judgement. Small to medium.*
Both phone runs raised the orbit, warped to see the new height and missed it (rows 20, 46; `26`, `51`). Desktop overshot its scan angle the same way (`O2/38`). Reaching 1,000× takes five taps at the top, and five back. The bottom holds readouts O3 hardly used: temperature, shield, distance to centre, and height repeating altitude (`25`). "Coast to" already exists, but on a phone it is inside Maps → Autopilot (`69`). After the lesson, offer it as one bottom button, and move warp down in portrait. Affects every phone pilot.

**2. Give portrait landings their view back.** *Judgement. Medium.*
The landing panel and status strip cover the bottom 43% of the screen, just below the feet (`33`). After the 500 m hover, "most of the ship was behind the bottom panel", so O3 dragged the view and turned the phone (row 87). In landscape the panel sits beside the ship, with ground and horizon in view (`36`). In portrait, shrink it to gap, speed, Settle, Zero rates and Cut. The opening loses something too: desktop shows city lights (`O2/11`), portrait dark cloud (`03`). Affects upright landings.

**3. Offer the Moon landing as the short phone game.** *Judgement. Small.*
Hover, crash, retry, land, walk, collect and reboard took under three minutes (rows 25–34; `33`–`42`). It is the best phone play here, yet five taps deep: Flights → New & saved flights → Landing → Practice landing → Start flight. The lesson instead leads to "Target the Moon", a trip of days with long 1× burns. Add "Practise a Moon landing" beside "Preview Moon trip" (`21`), saying that it saves separately. Affects new pilots short of time.

**4. Finish the touch controls.** *Small.*
- **Fault:** the burn slider covers about ±6,000 m/s in 128 px, roughly 100 m/s per pixel. The lesson wants 10. Taps near its centre gave −1792 and −1544 (`09`, `47`). Add − / + steps, as landing has.
- **Fault:** in Chromium the free planner draws Earth as an oval with stretched labels (`24`, `27`, `28`). WebKit draws it round (`51`).
- **Judgement:** walking buttons read Q W E A S D, Shift and C, and help says "Hold W or S" (`39`, `56`). Use words on touch.

**5. Come back paused after leaving.** *Untested idea. Small.*
Phone games get interrupted. Source: a hidden page stops the flight, then resumes it live at the same throttle or warp (`src/core/loop.ts`). O3's flight kept running while away (rows 23, 64), so the emulator never showed the phone case. After a few seconds away, return to "Paused while you were away · Resume". Affects most phone players.

## 3. Keep

- The full-screen portrait planner: chart above, one bright next step (`10`, `17`).
- "Tap Scan" and the gold outline on the real control (`03`).
- The walk: big buttons, Face target, and the astronaut beneath the ship (`41`).
- Landscape flight: whole ship, horizon and plumes (`19`, `63`).
- Settle, Pace and "Rate to brake" (`36`, `54`, `55`).

## 4. What I can't tell

- **Hand flying.** O3 held Thrust but recorded no use of the 12 steering and slide buttons (`13`). The biggest gap.
- **Real screen height.** Captures use all 390 × 844. Browser bars take some, so point 2 is probably worse in a browser tab.
- **Rotation on an iPhone.** WebKit broke on turning (`44`, `45`), possibly only in the emulator. If a real phone does it, fix that first.
- Frame rate, battery, sunlight, thumb reach and sound.
- Missions, docking, upgrades and jumps by touch.
