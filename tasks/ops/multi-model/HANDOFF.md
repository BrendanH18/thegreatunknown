# Three-model review and repair · 30–31 December 2026

Claude Opus 5.6 (high), Codex GPT-6.3 Astra (xhigh) and Gemini Neon (medium)
reviewed the whole game from `891ea1cc` in twelve parts, and made nine repairs.
A different model reviewed each repair.
Every finding and the reason for each decision is in [TRIAGE.md](TRIAGE.md).
The evidence is in the folder of each card.

Opus signed off the combined pass at `1a58800e` (S1). A second Opus reviewer
had approved saves, menus and phones at `e26ce923` (S2). Since then
those parts got the mission fuel advice, which Neon approved, new wording in
some refusals and Orbit's scrolling. The work is on `t3/multi-model-gameplay-review-pass`.
Nothing is pushed or published, and the hosted game is unchanged.

## What changed for a pilot

- **Taking over.** A tap on Thrust near the ground no longer drops a landing
  assist. Holding it takes over, and Cut always works, also with a second
  finger, from the keyboard while the mouse steers, and on a gamepad. Thrust
  held through a firm landing does not fire at the next launch. Held through a
  bounce, it usually still climbs away, at normal speed.
- **Advice.** The game no longer tells a pilot to cut or disengage where the
  ship would fall. It names what is flying and the way on.
- **Warp.** Time warp slows before bare ground, not only before air. The pilot
  can go on after the warning.
- **Burns.** Orbit says when a course meets the ground, why a burn can't be
  flown, and keeps fuel to turn the ship.
- **Missions.** Offers and advice count the landing, the air and the fuel
  aboard. Titan no longer strands a ship without a word, and a low tank is sent
  to a station first, also above the Moon and Mars.
- **Saves.** Switching flights says which rewards are lost. A late upload can't
  undo a restore, retries name every cloud save they replace, and an expired
  session says so.
- **Phones.** Directions name buttons that are on the screen. Panels show
  **More ↓** when there is more to read, and it turns the page.
- **Slow connections.** Downloads that keep moving no longer time out, and
  retries go on from what arrived.
- **High contrast.** Icons, switches and sliders stay visible.

## Decisions for the owner

1. Flight display and menu text keep fixed sizes. Only the briefing, account
   and transfer pages follow a larger browser font.
2. Some worlds have no landing mission in The Great Unknown, because no engine
   on offer can come back. Sandbox offers the hard ones with a caution.
3. Near the ground, a switch press on Thrust never takes over. It says what is
   flying and how to stop it.

## Known limits

**Flying**
- A pilot who warps on after the ground warning can still crash. One
  confirmation can cover a second ridge within about two minutes.
- Two passes that cleared a ridge by 6 m and 10 m were stopped one orbit early.
- Five seconds of thrust clears one pass, not every later one. A full stop from
  a grazing orbit can still end on the ground.
- A ship can still speed into Phobos beside it at high warp.
- Settle can run dry with less than about 50 s of hover fuel.
- The engine stays off while the gear settles, so a hard bounce near the 2 m/s
  limit can still tip a ship over on a small moon, even with Thrust held.
- A press on Thrust of 100 to 200 ms still drops an assist. Above 5 km a tap or
  a switch press takes over a guided burn or an Autopilot climb at once.
- The 5 m/s reserve can refuse a second burn on a nearly empty tank.
- Autopilot's Descend holds its hover until only the fuel for the climb back
  is left. That can take minutes. The messages name the way on.

**Controls and screens**
- The More tag can hide a word or the corner of a wide button until the pilot
  scrolls. System scrolls without the tag. Autopilot shows it, but a
  press on it does nothing.
- Cut on the landing panel acts on contact, so a stray drag can't be taken back.
- For three seconds after To orbit ends, the landing panel can still say to
  wait for orbit. After a refused edit in Orbit, the keyboard focus is out of
  view until Tab.
- Docking buttons ignore quick taps. Settings and Autopilot ignore a second
  finger.
- On the pads without the fuel to leave, the brief says to abandon the mission
  and the guide still says to step outside.

**Saves and connections**
- Links opened in the same tab still lose unsaved rewards. The display warns.
- Starting over in the same slot after a save of over five seconds leaves
  autosave off, and says so.
- If storage fails in two tabs, the last one to save wins.
- A third unresolved upload displaces the oldest marker. An unreadable cloud
  file can delay uploads by up to two minutes.
- A server error on the Earth Return's main file needs a fresh orbit. If the
  very first script of the page fails, only a reload helps.
- The ground can stay coarse if its downloads fail.

## Not tested

Real phones, Safari, gamepads, switches and graphics cards. WebGPU, native high
contrast and screen readers. Live sign-in. Hours of sleep. Everything ran on
Boat with software graphics and simulated input. Before promotion, watch a few
people play and use the [playtest sheet](../flight-polish/PLAYTEST.md).

## Checks

The final run covered everything that CI runs, on the approved source, with
software graphics on Boat.

| Check | Result |
| --- | --- |
| Types, lint, formatting, notices and asset checks | Pass |
| Unit tests | 3,671 pass, 1 skipped |
| World survey and database tests | 86 pass |
| Main browser suite in Chromium, Chrome and WebKit | 1,767 of 1,769 pass, 31 skipped |
| Input, planner, release and device suites | Pass, but for one stall in WebKit |

Two of the three failures were tests that looked at the wrong moment. They are
corrected and pass five of five. The third is a stall in WebKit before any game
code runs. The original build has it too. Three other one-off failures in
earlier runs have no known cause: two page loads that WebKit never finished,
and one autosave from a second tab that took over a minute in Chrome. None came
back in repeats. See [TRIAGE.md](TRIAGE.md#final-run-7c484534).
