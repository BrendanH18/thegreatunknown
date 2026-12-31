# P34 · Small laptop and tablet (O14)

L and T rows are O14's timeline. "Source": I read the code.

## 1. Answer

Both pilots wanted a lesson, a mission, a Moon landing and a walk, and got all four in 25 minutes. The laptop (1366 × 625 of page) feels designed for in flight, but its menus barely fit. The tablet gets the desktop layout with fewer labels: roomy on its side, least considered upright. A real person would most likely stop looking for the Moon landing, or after the first sample, when nothing leads to the second. **The one change: after a sample, offer the next site as a button.**

**The tablet's list: almost certainly the emulator, about 95% sure (source).** It is a plain browser list with a plain change handler (`expedition.ts:45, 108`). The browser draws the open list, so the game never sees that tap. The Import & restore list, separate code on a paused screen, failed too (T44). Tablets normally show their own picker, not the 27 px desktop rows in `58-tablet-selector.jpg`. But nobody has shown that it works: the laptop used arrow keys (L33), and the test sets the value directly. One tap on a real iPad and an Android tablet would settle it.

## 2. Five points

**1. The walk stops leading after the first sample (judgement).**
- *Meets:* The ticked site stays selected and Collect goes grey (`31-laptop-sample.jpg`, `57-tablet-core.jpg`). The next site is inside the list. Boarding and stepping out again selects it (T31).
- *Affects:* everyone who walks.
- *Do:* turn the grey button into **Next: Ejecta ridge**, then **Return to ship**. Don't switch by itself: the finding must stay readable.
- *Effort:* small.

**2. Buttons move under the pointer (fault).**
- *Meets:* **Fly silent** moves the toolbar 50 px left, so Pause lands where Settings was (`03` and `04`, `41` and `48`). The laptop pilot paused an armed burn that way (L11). After Export, a new notice pushed Landing down and the click opened the Jump drive guide (L23).
- *Affects:* silent pilots, and anyone using Export. Before a sound choice, arming a burn moves it too (source).
- *Do:* reserve the speaker's space from the start (`flightSound.css:209`). Fix the notice's place.
- *Effort:* small.

**3. Landing help disappears when needed (fault, then judgement).**
- *Meets:* With Mark open, the panel says "choose Settle −0.5 below", but Settle is gone while the hover burns fuel (`38-laptop-mark.jpg`). Folding the panel to see the ground also removes Settle and Zero rates (`26-laptop-collapsed.jpg`).
- *Affects:* pilots who mark or fold.
- *Do:* keep Settle and Zero rates in one row in both states.
- *Effort:* small to medium.

**4. The Moon landing is behind the wrong door (judgement).**
- *Meets:* **Landing controls** in Earth orbit shows "Pad gap 406.2 km" and no practice (`50-tablet-wrong-landing.jpg`). Practice is under New & saved flights → Landing. On the laptop that panel can't show both Return to flight and Practice landing (`24-laptop-site.jpg`).
- *Affects:* new pilots.
- *Do:* D01's link, plus **Practice on the Moon** in this panel when far from the ground.
- *Effort:* small.

**5. The tablet speaks keyboard (fault), and upright it is cramped (judgement).**
- *Meets:* Scan F, Collect C, Q W E A S D, "Shift ↑↓ north". Walking help starts "Hold W or S" (`53`, `57`, `60`). Upright, the landing panel narrows from 331 to 267 px and units wrap, beside a largely empty screen.
- *Affects:* tablet players.
- *Do:* choose key labels by input, not width. Widen the upright panel to about 330 px.
- *Effort:* small to medium.

## 3. Keep

- The ship, feet, shadow and horizon stay clear at both sizes (`27`, `54`).
- Chart, numbers and Execute together (`09`, `44`).
- Scan becoming Collect in the same place.
- Walking controls split between both hands.

## 4. What I can't tell

- Whether hands reach the controls or cover the view.
- How a tablet's on-screen keyboard fits the coordinate fields.
- Whether the scrollbar over the last digits (`46-tablet-result.jpg`) appears on a real tablet.
- Smaller tablets. By the source, an upright screen under 760 px gets the phone panel, and 768 px doesn't.
