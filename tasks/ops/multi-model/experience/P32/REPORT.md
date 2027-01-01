# P32 · The impatient player

Pictures are in `O12/`. "Source" marks what I read in code. The clock ran at about real speed, so the waits stand. At 2 to 4 frames a second I can't judge motion.

## 1. Answer

This player wanted to grab the ship and go. The keys answer at once, but two minutes of flying alone lead nowhere: the ship turns, the engines light, a scan pays 4 data, and they still circle Earth.

**Where they would close the tab (my prediction):**

- **Alone, 2:35 (A10).** They held Space for 21 s to brake and the speed went *up*. Then they chose the Moon, pressed Frame, and read "Moon is behind Earth".
- **Tutorial, 2:06 (B11).** After two cancelled countdowns, the third reaches zero and says "Missed ignition".

**The arrow keys (A17) are neither slow nor a capture problem: normal flight has no arrow keys.** Steering is W A S D, and Settings refuses arrows too (source: `settings.ts:3`, `bindings.ts:142`). Fuel stayed at 11,730 kg; real steering burns some. I'm about 99% sure. It's a design gap.

## 2. Points

**1. The goal is a sentence, not a button (judgement). Changing this would help most.**
- *Meets:* "Target the Moon", for anyone who skips text. Alone, they targeted it and never got there in 20 minutes. In the tutorial flight they clicked the sentence and nothing happened (B16). Once they pressed **Engage**, lunar orbit was about 11 minutes away. They clicked the red warning too (P25, A15).
- *Do:* make the objective a button that opens the Moon trip, ready for **Engage**. Make "Impact risk" a button that turns the ship prograde and says "Hold Thrust", which cleared the warning in A53. **Small to medium.**

**2. A tap on W leaves the ship spinning, so Space pushes in a random direction (judgement).**
- *Meets:* 1.4 s of W gives about 20° a second until something stops it (source, my sum). After a few taps the ship had turned over, and Space slowed it down (`02-space`). The only hint is "Check thrust direction against velocity".
- *Affects:* everyone who flies by hand.
- *Do:* on new flights, stop the turn when the key is released. **Stop rotation** already does this and shows as DAMP. During thrust, show "High point 412 km, rising". **Small, then medium.**

**3. The lesson accepts a burn that can't fire (fault, from source and B11).**
- *Meets:* **Execute** with 17 s left and the ship 130° off. The display reaches "0.00°", then "Missed ignition" (`43-result`).
- *Why:* ignition needs a far finer aim than the display shows. From 130° that takes 21 to 24 s by my sum. Execute doesn't check.
- *Do:* work out the turning time from the real angle and refuse with "Not enough time to turn". **Small.**

**4. The lesson punishes eager presses (judgement).**
- *Meets:* a second click cancels the scan (`36-again`). The box beside the countdown is **Abort burn** (`41-abort`). W cancels (B10). Warp stays at 1× (B08).
- *Do:* ignore a second click on Scan for a second. Let the countdown run faster until 10 s remain (the source holds it at 1× on purpose). **Small to medium.**

**5. Arrow keys do nothing (judgement).** Let them steer as well as W A S D. Keep their landing panel use. **Small.**

## 3. Keep

- The first picture, and engines that light when Space is pressed.
- Scan and Collect: two keys, a reward within 10 s (A03).
- One gold button back to orbit after the crash (`28-failure`).

## 4. Can't tell

- Whether real people leave at these moments. O12 was told to stay 20 minutes.
- Whether sound, or a full frame rate, makes thrust feel worthwhile.

## 5. First round and plans

- **Supports:** draft rows 2, 3 and 5, the "Duration" fault, P03 on time warp, and D04 ("Reload loses rewards", `49-dust`).
- **Weakens:** D02: its Turn and Stop cards miss anyone who skips the lesson. D03: its new words don't cover an armed burn that misses. D05: it leaves the lesson out. D06: its better goals stay text.
- **Contradicts:** P04's "few would quit over the cost", for this player.
