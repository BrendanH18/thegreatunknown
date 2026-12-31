# D09 · Rewards that match the work, upgrades that open places

**Do it, but not as row 8 says.** Change the two late engine levels, the merit
for landings and the jump cooldown of the top ranks. Don't pay resources for
samples: old saves would stop loading, and resources aren't what runs short.

From the source and the captures. Nothing was run. Figures marked *calc* are mine.

## Today's economy

Everything is in `core/missions.ts`, `game/validation.ts`,
`game/upgradeCosts.ts`, `game/payload.ts` and `ship/burn.ts`.
**Bold** is the proposed change. All else stays.

| Earned from | Today | New |
| --- | --- | --- |
| First scan of a world | 4 data (Moon 6) | same |
| First orbital dust there | 2 resources | same |
| Field sample on foot | nothing by itself | same |
| First light · scan, dust | 2 merit | same |
| Sea trials · dock, leave with instrument | 2 | same |
| Two bearings · two scans 45° apart | 3 | same |
| Return signal · go back, scan | 3 | same |
| Ground truth · two samples, orbit | 4 | **8** |
| Special delivery · sample, dock (from 2 merit) | 5 | **8** |
| Second camp · sample 0.25° away, orbit (from 2) | 5 | **8** |
| Station to station · two dockings (from 2) | 6 | same |
| The long way home · jump, scan, dust, return, scan (from 5, with a drive) | 8 | same |

Each mission pays once per world. Merit is never spent.

| Rank | Merit | Scan range and speed | Jump fuel | Jump cooldown today | New cooldown |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cadet | 0 | – | – | – | – |
| Surveyor | 2 | +15% | – | – | – |
| Navigator | 5 | +15% | −10% | −10% | −10% |
| Pathfinder | 10 | +30% | −10% | −10% | **−50%** |
| Expedition lead | 18 | +30% | −20% | −20% | **−75%** |
| Fellow | 30 | +50% | −20% | −20% | **−90%** |

| Upgrade | Price for level 1 / 2 / 3 | Effect at level 0 / 1 / 2 / 3 | New |
| --- | --- | --- | --- |
| Main engine | 3 data + 1 resource / 6 + 2 / 9 + 3 | 450 / 465 / 480 / 495 s | 450 / 465 / **600** / **900** s |
| Scanner | 2 data / 4 / 6 | 1,000 / 2,000 / 3,000 / 4,000 km, 4 / 2 / 1.33 / 1 s | same |
| Heat shield | 1 + 2 / 2 + 4 / 3 + 6 | 20 / 30 / 40 / 50 MJ/kg | same |
| Jump drive | 2 + 1 / 4 + 2 / 6 + 3 | locked / 500 / 250 / 167 kg, 60 / 30 / 20 s | same |
| Spectrometer or Relay (one bay, at stations) | free | +50% scan / −20% jump fuel and cooldown | same |

Hull colours, refuelling, repairs and tows are free.

**What the table shows.** Buying everything takes 48 data and 24 resources,
exactly twelve ordinary worlds. Engine and drive alone take 30 and 12, so data
runs out first. O1's idle 17 data and 8 resources would have bought engines 2 and 3
(15 and 5), but together those add only 6% delta-v.

## Can engines open refused worlds?

Yes. Full tank, *calc*: 6,118 / 6,322 / 6,526 / 6,729 m/s today,
6,118 / 6,322 / **8,157** / **12,235** m/s proposed. The quote keeps about 75 m/s back.

| Refused trip | Needs (m/s) | Had | Engine 2 | Engine 3 |
| --- | ---: | ---: | --- | --- |
| Ochre → World 2 (O1 row 79) | 7,190 | 6,168 | yes, 860 kg left | yes, 4,360 kg |
| O4's fifth star → World 2 (O4 row 111) | 9,780 | 6,062 | no | yes, 1,160 kg |
| Jupiter high orbit → Europa (G116) | 6,870 | 6,552 | yes | yes |
| Jupiter high orbit → Io (G116) | 8,370 | 6,552 | no | yes |
| Shepherd → Hyperion (G118) | 6,920 | 6,654 | yes | yes |
| Saturn → Earth (G61) | 10,720 | 6,645 | no | yes, 1,050 kg |
| Ochre → World 3 (O1 row 79) | 18,220 | 6,168 | no | no |

The needs were quoted with the old engines. New burns are longer, so a narrow
yes is unproven. Earth to Jupiter needs at least 6,655 m/s (*calc*), just out of
reach today. Engine 3 should cover it, but the coast takes about 14 real minutes
at top warp. Other stars are where this pays.

**The early game stays as it is.** Levels 0 and 1 don't change, so the lesson,
the manual Moon course and the trade-in don't either. Engine 2 costs 9 data in
all. Earth gives 4 and the Moon 6, so it comes after the first Moon trip or two
jumps. Engine 3 and a drive need five worlds: 38 minutes
for O4, 51 for O1.

About 900 s is the usual figure for nuclear thermal designs. Record a source, and
note that the ship's mass and thrust stay the same.

## 1. What the player sees

The same words on desktop and phone, in the existing cards.

1. **Upgrades, Main engine.** “600 s specific impulse · 8.2 km/s on a full tank”.
   “Next · 900 s · 12.2 km/s on a full tank · Nuclear thermal”.
2. **A refused trip in Autopilot.** Instead of “Even a full tank falls short of
   this estimate”: “Main engine 2 should cover this trip.” With a low tank: “Main
   engine 2 and a full tank should cover this trip.” If nothing would: “Too far
   for any engine from here.”
3. **Mission list.** Landing jobs show +8.
4. **Rank page.** “Pathfinder · 10 merit · Scan range and rate +30% · Jump fuel
   −10% · Jump cooldown −50% · Third white stripe on your hull”. The fourth and
   fifth stripes are gold.

With a Relay, O1's 43 s cooldown as Pathfinder becomes 24 s.

## What an existing pilot sees after the update

| | On this device | In the cloud |
| --- | --- | --- |
| Data, resources, upgrades owned | Unchanged | Unchanged |
| Merit | Recounted when the flight opens: +4 for each Ground truth, +3 for each Special delivery or Second camp. O1: 21 → 24. O4: 10 → 14. Nobody loses merit or rank | Same on every device with the new build. The file isn't rewritten until the next autosave |
| Rank | May rise, with no message | Same |
| Engine 0 or 1 | No change | Same |
| Engine 2 or 3 | More delta-v at once, same fuel. O4's last save: 1,770 → 3,217 m/s | Same |
| Sandbox | Always engine 3: 6,729 → 12,235 m/s | Same |
| A cooldown already running | Finishes as saved | Same |

The server stores flights unread and knows no merit or prices, so it needs no
change. The save version stays 7.

**An old tab is the exception.** It counts Ground truth as 4. If a new pilot files
only that and then accepts The long way home (from 5), the old build judges the
save invalid. So would a rollback. Either could also refuse scans made with the
added range of an earlier promotion.

## 2. The smallest version

1. Engine 600 and 900 s, with the card and refusal lines.
2. The three landing rewards at 8.
3. A separate cooldown figure for each rank, and the stripe on the Rank page.

**Leave out:** pay for samples, new prices, new mission types (save version 8) and
jump range by drive level. A named place for each rank is the best next step,
after D06 and D08.

## 3. Where it goes

- `src/ship/burn.ts` `engineExhaust`: a table of four. Every burn and quote uses it.
  `ticks.ts` refreshes delta-v on load.
- `src/core/missions.ts`: three rewards, and `cooldown` in `ranks`.
  `src/game/payload.ts` `jumpCost`: use it.
- Words in `src/ui/upgrades.ts`, `missionPanel.ts`, `journal.ts` and README.
- `src/ui/jumpReserve.ts` `transferAlternative`: compare the shortfall with
  higher levels. Recheck `shortFromShepherd`, too far “even at engine 3”.
- Recheck `reach` in `missionBrief.ts` and `needsReturnPlan` in
  `missionOffers.ts`. Both assume a weak best engine.

**Never change** `price`, `dataAward` or the 2 resources for dust in place.
`validation.ts` recomputes both balances and refuses any save that differs by one.
Never raise a mission's `requires`, which would invalidate old reports.

## 4. What could go wrong

- **Heavier ships.** Less fuel burned means more left at touchdown, with the same
  thrust. Sandbox's Earth practice starts with 16,000 kg under a promise: “Keep some
  throttle margin for the landing” (DECISIONS, 21 December). Fly it again.
- **Landing jobs on heavy worlds.** `needsReturnPlan` gives the ship “the benefit
  of its best engine”. With 12 km/s it would stop ruling out large airless
  worlds. Check thrust at arrival mass before offering a job there.
- **Longer burns.** O4's 171 s burn becomes about 190 s, and a full tank lasts
  662 s instead of 364. Burns can't be sped up, so this adds waiting (D05).

## 5. How to know that it worked

- Every O1 and O4 export loads, with the same balances and the merit above.
- Quotes for the seven trips at each engine level, then one flight to capture
  with engine 2 and one with engine 3.
- Earth, Venus, Mars and Moon practice in Sandbox, landing and leaving.
- The lesson, manual Moon course and trade-in tests pass unedited.
- Watch a person get a refusal. Do they buy the engine and go back for that world?

## 6. Whether to do it

Yes. **Medium:** the code is small, but Sandbox landings, mission offers and the ten
or so test files that use engines 2 and 3 need rechecking. If time is short, ship
the merit and cooldown first. The engine opens places and carries most of the risk.

It won't fix sameness. World 2 is worth reaching only if it looks different from
World 1, so D07 and D08 should come first or alongside.
