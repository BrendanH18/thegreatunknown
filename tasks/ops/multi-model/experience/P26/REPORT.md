# P26 · Running out of fuel (O6)

Pictures are `O6/NN`, rows are O6's timeline.

## 1. Answer

During a burn, the first fuel warning comes at **0 kg**. Near Earth that is too late: the free tow had closed at about 5,800 kg without a word. In a safe orbit in Sol the way out is excellent. On an escape path or one that skims the ground, the tow is refused with advice an empty ship can't follow, and a rewind feels like lost progress. Many would stop at `10-no-tow`.

| Where | First warning | Way out | Feels |
| --- | --- | --- | --- |
| Earth, escaping | 0 kg | Rewind, losing the scan and 4 data | Unfair |
| Moon, skimming the ground | Terrain risk, 4,129 kg | None found | Unfair |
| Earth or Moon, safe orbit | Low fuel, engine off | Free tow, nothing lost | Generous |
| Other star, long burn | 0 kg | Checkpoint, 93 s lost | Fair, by luck |
| Other star, one-way jump | Before jumping | None found | Warned, but final |

## 2. Points

**1. The tow refuses the ships that need it most (fault).**
- *Meets:* "Low fuel? Check for a free tow", then at 0 kg "Escape path · enter a bound orbit first" or "Raise periapsis above the atmosphere and terrain first" (`10-no-tow`, `28-rejected`).
- *Why (source):* `meeting.ts:421–424` checks the orbit before the fuel. The tug needs a closed orbit that clears the ground.
- *Affects:* anyone who holds Space.
- *Do:* say "Too fast for the tug" or "Too low for the tug", with an **Earlier checkpoint** button when one exists. **Small.** Later, let the tug fetch any ship near the planet. **Large.**

**2. No fuel warning while the engine burns (fault).**
- *Meets:* "Scan Earth" from 16,976 kg to 0 (`08-left`, HUD.csv). The ship passed escape speed at 5,791 kg (my sum). A tow was offered at 6,103 kg (E18).
- *Why (source):* the low-fuel line needs an idle engine, a safe orbit, Sol and no open Earth scan (`guide.ts:171–253`). The alarm sounds only in cockpit view, at 500 kg.
- *Affects:* everyone who flies by hand.
- *Do:* warn on the path: "Leaving Earth · Cut engine". Show "Low fuel" during burns. At other stars, warn at two jump fares, then one. **Small to medium.**

**3. At another star the advice can point to nothing (fault).**
- *Meets:* "Check … for an earlier checkpoint", with no such button (`47-checkpoint`). One existed after the long burn (`56-empty-guide`). In source it is kept for a dangerous path, not for low fuel.
- *Affects:* explorers, who lose most: a survey, two mission steps and two upgrades.
- *Do:* keep a checkpoint before **Jump anyway**. Name the button only when it exists. **Medium.**

**4. The upgrade that saves the ship isn't mentioned in time (judgement).**
- *Meets:* the jump warning (`41-one-way`) doesn't say that drive 2, already affordable, halves the fare. Bought before leaving, drives 2 and 3 gave the same trip +8 merit and a way home (S24–S27). Bought after, they still left it short (S12).
- *Do:* add "Jump drive 2 cuts this to 180 kg". In the shop: "Still 58 kg short". **Small.**

**5. "Fuel empty" disappears (fault).**
- *Meets:* release Space and the line returns to "Scan Earth" or the mission (E12, S14).
- *Do:* keep it up, with the way out. **Small.**

## 3. Keep

- Free tow, service, and 40 kg on request beside a station (`34-tug`, `60-emergency`).
- "You could be stranded", with Cancel as the main button.

## 4. Can't tell

- Whether people watch the fuel number.
- **Missing fact:** whether the dry Moon ship had an Earlier checkpoint. O6 didn't look.

## 5. First round and plans

- **Supports:** P04 point 4 and the draft's fuel fault, now seen in Exploration. Move it up. D06's refuel trip to Meridian, now flown (S18–S19).
- **Weakens:** the draft's "Quick recovery". D04 row 33: 1,800 kg comes about 73 s of burning after escape.
- **Gap:** D10's welcome card doesn't mention an empty tank.
