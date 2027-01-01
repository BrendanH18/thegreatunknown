# P1 · First flight from a Moon landing

Combined preview on Boat, fresh Chromium guest, Playwright 1.66 at 1440 × 900. I used visible controls and checked the browser archive read-only.

## Flight

1. From the homepage I chose **Explore the game → Try a Moon landing**. At 25.0 m I pressed **Cut** to crash.
2. I held [Try again](crash.jpg) at its centre and released. I used **Settle −0.5** and **Pace 4×**. Pace returned to 1× near touchdown.
3. I stepped outside, collected a regolith core and returned to **Board**. [Back aboard](aboard.jpg), I followed **Fly from Earth** and chose [Start lesson](earth.jpg).
4. I scanned Earth, collected dust, added and reviewed a 10 m/s prograde burn at T+60 and chose **Execute next burn**. I reopened Orbit for the [comparison](comparison.jpg) and selected **Preview Moon trip**.
5. I engaged Autopilot and [reloaded during departure](beforeReload.jpg). I followed [the log](afterReload.jpg) to re-engage **Fly to Moon**. I timed the [new quote](reopen.jpg) from **Engage** to handback. Both timings used a real clock, default warp and Low graphics at 0.50× render scale.
6. I loaded Sandbox from **Flights → New & saved flights** and tried **Fly from Earth** with a save. In a second fresh guest session I used **Play now → Start tutorial**, repeated the lesson and timed the Moon trip without reloading.

## Faults

**Confusing impact warning, 2/2 trips.** Leave Autopilot engaged after Earth departure. During **Coast to Moon** I expected it to say whether I needed to intervene. At 5 min 26 s and 5 min 39 s respectively, a red [Impact risk · Check periapsis](impact.jpg) appeared for 4–5 seconds. It didn’t identify the body or say whether Autopilot would handle it. It cleared at **Capture at Moon** without input. I didn’t establish whether the underlying prediction was wrong.

## What worked

- **Try again** was first and gold. Its 354 × 44 px rectangle stayed in place from first appearance through mouse-down. One click restored the hover.
- **Saves after landing** cleared at touchdown. [Loading Sandbox](restored.jpg) restored 17,543 kg and one sample. **Fly from Earth** offered the lesson on first use, then **Continue Exploration · Earth** on return. That restored lunar orbit.
- **Rewards unsaved** cleared. Four data and two resources survived. The lesson raised apoapsis by the predicted 35.4 km.
- **Saves after this burn** held true. The lesson saved 17,944 kg. Reload during departure restored that fuel with zero throttle and the Moon targeted. Completed departure and capture saved 5,894 kg and 3,876 kg respectively. **Burn left** counted down without going negative.
- **Time to fly** quoted 7–15 min both times. The re-engaged trip took 8 min 19 s to [lunar orbit](arrival.jpg). The uninterrupted trip took 8 min 28 s. Both arrived 108 km above the Moon without intervention.
