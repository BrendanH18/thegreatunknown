# G196 · Fuel warnings above 40 m in air

On Boat `bx_rppz6s38` I compared `60e8143f` with the lead's first
[landing risk](../../../../src/ui/landingRisk.ts) trial, Git blob
`a0cf7ee6dc4dffa78c9d81a77e350945bbd0c203`. The trial checks free
flight above 40 m through 5 km at up to 10 m/s vertically in either
direction and 80 m/s sideways. It recovered the slow flights below.
It also missed a rising ship and overestimated fuel use in dense air.

## First opportunity to recover

Use the [reserve fixture](../../../../tests/landingReserve.test.ts),
Sandbox seed 1, automatic site and 60 Hz flight. For trim, fly Rate zero
for three seconds first. Read the live fuel cue every half second.
On the first Approach suggestion wait three seconds, select Approach,
wait for the 8 m hover, then allow three seconds each before selecting
Rate and Settle −0.5. Times start at the indicated mode. Each baseline
flight in this table ran dry and crashed without an Approach suggestion.
All five trial flights reached gear support with full integrity.

| Body and start | Mode | Baseline first fuel cue | Trial first Approach | At support |
| --- | --- | --- | --- | --- |
| Mars 2,500 m, 1,300 kg | Rate −7 | 68.0 kg at 799 m | 0.5 s, 1,299.9 kg | 819.8 kg |
| Mars 150 m, 487 kg | Rate −1 | 68.7 kg at 63 m | 0.5 s, 485.2 kg | 248.8 kg |
| Mars 2,000 m, 480 kg | Manual | None | 2.5 s, 452.7 kg | 48.7 kg |
| Mars 2,000 m, 750 kg | Level | None | 54.5 s, 453.0 kg | 41.9 kg |
| Io 1,200 m, 245 kg | Manual | None | 10.5 s, 213.8 kg | 27.1 kg |

Five seconds per control on the first flight left 791.4 kg.

## Rising on inherited trim

At 2,000 m with **1,100 kg on Mars in Level**, the trial gave no fuel
cue before burnout at 6,406 m and a crash. In a separate experiment
I changed only `Math.abs(vertical) > 10` to `vertical < -10`. At 110.5 s
the ship was rising at 20.18 m/s through 2,766.5 m. The first Approach
suggestion came with 483.5 kg and the ship landed intact with 32.4 kg.

Manual at 2,000 m with 750 kg warned at 468.5 kg and lost the warning
at +10.05 m/s with 282.7 kg. The one-sided experiment kept the warning
until drift exceeded 80 m/s with 63.3 kg. Neither offered Approach.
Forcing it three seconds after the first warning brought the ship to
hover over uneven ground. The drift check on the suggestion matters.

## Speed and drift

For initial motion, add the stated speeds along local east and up to
the raised ship's velocity before opening the journey. Keep Rate's
lateral targets at zero.

- Mars 2,500 m, 850 kg, Rate −7 and 130 m/s east first warned at
  79.18 m/s drift. Approach appeared at 0.15 m/s and landed with 51.0 kg.
  Starting at 70 m/s east instead gave a caution without suggesting
  Approach during the first six seconds.
- At the same gap and fuel with −160 m/s initial vertical speed and
  zero added drift, Rate −7 first offered Approach at −9.61 m/s,
  5.5 s in. Rate −10 took 13.5 s. Both landed with over 160 kg.
  Holding Rate −10 from rest at 2,000 m on Mars with 900 kg or Io with
  480 kg kept the caution above 40 m while fuel lasted. Both crashed
  when the pilot ignored the suggestion.
- Mars 300 m, 300 kg, unpowered Manual at −85 m/s kept the urgent Rate
  instruction. Rate zero from −145 m/s kept the impact message.
  Both matched the baseline at the first reading.
- With one second to switch to Settle below 40 m, Mars 2,500 m,
  4,000 kg at Rate −7, Io 1,200 m, 1,100 kg at −10 and Venus 2,000 m,
  9,000 kg at −10 all reached support without a fuel cue on the way down.

## Dense air

At 2,000 m and Rate −10, Venus with 2,900 kg and Titan with 485 kg
both suggested Approach at 0.5 s. Holding Rate and selecting Settle
at the first sample below 40 m landed intact with **674.8 and 139.4 kg**
respectively. Taking Approach instead left 2,288.6 and 396.8 kg.
Starting directly in Approach at 2,000 m with just 800 kg on Venus or
145 kg on Titan also flashed **Low fuel · Impact risk** until the fall
exceeded 10 m/s. Both landed with 352.9 and 62.8 kg respectively.
The vacuum estimate misses how much braking the air supplies.

These are selected simulations of the journey, gear and cue functions.
They do not cover the rendered panel, touch interaction or other sites.
All temporary probes and trial modules stayed on the assigned Boat.
Boat returned 404 after deletion.
