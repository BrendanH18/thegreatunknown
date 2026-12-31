# Player-experience review · second round

The owner asked for many more agents. The first round is four operators (O1 to
O4) and fourteen reviewers (P01 to P14). This round plays what nobody has
played, reviews each new journey, turns the main recommendations into plans that
can be built, and challenges the verdict. The rules in [BRIEF.md](BRIEF.md)
apply to everyone. Still review and recommendations only: nobody changes the game.

## Operators (Codex GPT-6.3 Astra, xhigh)

Each has its own Boat sandbox and plays for 40 to 60 minutes of real time. When
several sandboxes run at once the game can be slow. Compare a countdown with the
wall clock early on and write down the ratio. Drive several inputs from one
script where a person would act quickly. Chromium unless the card says otherwise.
You may start from an exported save of the first round, brought in through the
game's own **Import & restore**, where the card says so.

| Card | Who is playing, and what |
| --- | --- |
| O5 | A phone player, 390 × 844 and 844 × 390, touch only. Steer by hand with the on-screen steering and slide buttons. Then a mission, a docking, an upgrade and a jump, all by touch |
| O6 | A careless pilot in Exploration who burns fuel until it is nearly gone, once near Earth, once near the Moon and once in another system. What does the game say and when, is the pilot stranded, what does getting out cost? Start the later cases from O1's saves |
| O7 | The second evening. Start from O1's final save and play 60 minutes more, following the best reason to go on. Try Station to station, Second camp and the upgrades nobody has bought |
| O8 | A sightseer in The Great Unknown who wants the strangest places: lava, ice, a gas giant, rings, two suns. Use only the charts and lists on the screen to find them, and go to as many as the ship can reach |
| O9 | Someone who wants to share. Practice landings, the Observatory, Photograph in every situation, location links opened in a fresh profile, and what a friend sees after opening one |
| O10 | The homepage's "Bring your ship home": Earth Return and every other flight through air that the game offers. Fail once, succeed once |
| O11 | The homepage's Jupiter and Saturn. How does a new pilot get there, how long does it take, what is there to do, and what do their missions ask? |
| O12 | An impatient player who skips every text, tries to fly by hand at once, presses keys to see what they do, and never opens a menu unless it is the obvious next thing. 20 minutes, twice, in fresh profiles |
| O13 | A pilot with a keyboard only, larger browser text, reduced motion and high contrast emulated. Tutorial, first mission and a landing. Note effort and dead ends, not only faults |
| O14 | A small laptop, 1366 × 768, for 25 minutes, then a tablet, 1024 × 768, touch only, for 25. Tutorial, first mission, Moon landing practice and a walk. What fits and what hides the view? |

## Reviewers of the new journeys (Claude Opus 5.6 High)

P20 + n reviews operator On: P25 for O5 through P34 for O14, P21 for O1-mars and
P22 for O2-moon. The question is the same for all: **what did this player
want, did the game give it to them, where would a real person have stopped, and
what is the one change that would have helped most?** Check the operator's claims
against the pictures. Say which points of the first round this journey supports,
weakens or contradicts. Use the report format of BRIEF.md.

## Designers (Claude Opus 5.6 High)

One recommendation each, turned into a plan that a builder could start on. Read
the draft REPORT.md, the reports that its row names, the captures behind them,
and the source. Write `PLAN.md`, at most 1,000 words:

1. **What the player sees**, step by step, on desktop and on a phone, with the
   exact words. Canadian spelling, short and plain. Follow
   [ART_DIRECTION.md](../../../../docs/ART_DIRECTION.md) and AGENTS.md.
2. **The smallest version** that gives most of the value, and what to leave out.
3. **Where it goes**: files and functions, saves or shared types it touches, and
   how old saves and cloud saves stay valid.
4. **What could go wrong**: physics, safety of the ship, existing promises in
   DECISIONS.md that it would break. Quote them.
5. **How to know that it worked**: tests, and what to watch a person do.
6. **Whether to do it at all.** If the source shows that the idea is worse than it
   sounds, say so.

| Card | Recommendation |
| --- | --- |
| D01 | A Moon landing one press from the homepage and the end of the lesson |
| D02 | A first lesson that lets the pilot turn and fly the ship, and leads on to the manual Moon course |
| D03 | Seeing the lesson's result: coast to the high point as one button, teaching time warp |
| D04 | Words for saving and for normal events that now read as trouble, all of them in one table |
| D05 | Pace, shorter countdowns and honest times in Autopilot |
| D06 | One named next goal at all times, and next jobs under a filed report |
| D07 | Worlds that look different: four or five looks from data the game has |
| D08 | Choosing the arrival planet, and varied first suggestions |
| D09 | Rewards that match the work, and upgrades that open places |
| D10 | Coming back: a recap on resume, a line on the homepage, and moving a guest flight |
| D11 | Photograph and arrivals: the camera within reach, and moments that are marked |
| D12 | Portrait phone landing and warp within reach of the thumb |

## Panel (Claude Opus 5.6 High)

| Card | Question |
| --- | --- |
| P15 | Challenge the top recommendations: is the evidence enough? |
| P16 | Challenge the readiness verdict, and list what only people can answer |
| P17 | Do the twelve plans fit together? Conflicts, order of work, and what to cut |
| P18 | Read every report as the owner with one week. What goes in, what stays out? |
| P19 | What did both rounds miss? Look for journeys, players and promises nobody covered |

## Experimenters (Claude Opus 5.6 High)

The plans leave facts open that a throwaway experiment can settle. These cards
may write and run scripts and prototypes **inside their Boat sandbox only**.
Nothing they build goes into the game or into Git. They hand over the numbers,
the script as text, and what a builder should do differently.

| Card | Question |
| --- | --- |
| E1 | D02 and D03: can the Moon course start from the lesson's orbit, for lesson burns at different times and after some turning? What does the station offer after coasting to the high point? |
| E2 | D07, D08 and D09: over several hundred systems, what kind of world does a pilot arrive at, which looks would the new rule give, what else could be chosen, and which quotes would each engine cover? |
| E3 | D05 and D04: what do 4× and 16× Pace cost through a whole Autopilot trip, is the flight identical, and how long do "Rewards unsaved" and "Autosave paused" stay up at normal speed? |

## Last three journeys (Codex GPT-6.3 Astra xhigh, asked for by P19)

| Card | Journey |
| --- | --- |
| O15 | Leaving during a burn, a countdown and a landing, then coming back from the homepage |
| O16 | Arriving from a post: shared links with the tags that social apps add |
| O17 | The first ten minutes in desktop Firefox and WebKit, and turning a phone in WebKit |

