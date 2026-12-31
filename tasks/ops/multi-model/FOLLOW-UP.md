# Next phase: the game through a player's eyes

**Status: done 31 December 2026.** Result: [REPORT.md](experience/REPORT.md). Shared brief: [BRIEF.md](experience/BRIEF.md).

The owner asked for this on 30 December 2026 in T3 thread
`43c323cf-73c9-4023-8fc3-2a18ba771cfb`: run it here once the current pass is
finished, and prioritise their Claude tokens because the plan resets on Friday
1 January 2027 (Vancouver time). The detailed brief came from the agent in that
thread. The lead checked it against the owner's own messages there.

## When to start

All of these are done. A quiet moment between agent reports does not count.

1. Every repair is reviewed and merged, including Neon's slow connection review.
2. The full test suites have run on the combined build and failures are settled.
3. Claude Opus 5.6 High has signed off the combined build.
4. HANDOFF.md, PROGRESS.md and reviews/LOG.md are current.

Then report the finished pass and go straight on, without waiting for another
message. Don't shorten the current pass to reach Friday sooner.

## Who does what

- Claude Opus 5.6 High leads, designs the scenarios, reviews independently,
  analyses and recommends. Use it for as much of the work as is useful.
- Codex GPT-6.3 Astra only drives the game on Boat and captures evidence.
- No other models and no broad sweep. The current pass keeps its own models.
- Usual rules: isolated checkouts, Pi load checks, short Boat leases that stop
  themselves and are extended when needed.

## Staffing

The owner added: "make sure it uses lots of sub agents". The number and split
below are the other agent's proposal, taken up by the lead. Twenty subagents,
not counting the lead or anyone from the current pass: four Astra operators
and sixteen Claude Opus 5.6 High reviewers. Each has one assignment.

**Operators (Codex GPT-6.3 Astra, on Boat)**

| Card | Journey |
| --- | --- |
| O1 | One uninterrupted flight of one to two hours, desktop. Records frame rate and memory through the session |
| O2 | A new pilot on desktop, from the homepage through the tutorial, first mission and first upgrade |
| O3 | A new pilot on a touch phone, making ordinary mistakes and recovering from them |
| O4 | A returning pilot: resumes a saved flight on desktop and touch, then starts The Great Unknown |

Each hands over screenshots or video, a timeline with real and game time, and
saves at the main decision points. They describe what happened and leave the
judgement to the reviewers.

**Reviewers (Claude Opus 5.6 High, isolated read-only worktrees)**

| Card | Question | Wave |
| --- | --- | --- |
| P01 | Does the homepage make someone want to play, and is its promise kept? | 1 |
| P02 | What does a new pilot understand after five minutes? | 1 |
| P03 | Does the tutorial teach what the next hour needs? | 1 |
| P04 | After a mistake, does the pilot know what went wrong and want to retry? | 2 |
| P05 | Does the touch version stand up as a game of its own? | 2 |
| P06 | Are mission choices real choices, or the same loop with new names? | 2 |
| P07 | Do rewards and upgrades change how the game plays? | 2 |
| P08 | How much time is spent waiting, and what fills it? | 2 |
| P09 | Does discovery surprise, and do worlds feel different? | 3 |
| P10 | What pulls a pilot back the next day, and does returning feel good? | 3 |
| P11 | Where does the second hour go flat, and what would carry it? | 3 |
| P12 | Do the sights, sound and landings give moments worth sharing? | 3 |
| P13 | Does the long session slow down, and would a player notice? | 3 |
| P14 | Who would recommend this, to whom, and what would stop them? | 3 |
| P15 | Challenge the top recommendations: is the evidence enough? | 4 |
| P16 | Challenge the readiness verdict, and list what only people can answer | 4 |

Operators start first and reviewers start as captures arrive. Up to seven at
once, fewer when Pi load, memory, a provider limit or Boat calls for it.
Reviewers judge from the evidence on their own before seeing each other's
conclusions. P15 and P16 see the draft report. If a limit prevents twenty,
report the actual number, the coverage and the gaps. Don't switch models.

On 31 December 2026 the owner asked in the lead's thread for "more agents, more
load. Mega swarm". The second round is in [SWARM.md](experience/SWARM.md).

## What to find out

Would a player keep going, and recommend the game to someone else?

- One natural, uninterrupted journey of one to two hours on the combined build.
- Shorter first-time and returning pilot sessions, on desktop and touch.
- The opening tutorial and recovering from mistakes, the first mission and
  upgrade, returning to a saved flight, and what sustains exploration after
  the first loop.
- Start from what a player can see. Note confusion, boredom, repetition,
  delight, meaningful choices and reasons to return, each with evidence.
- Watch for slowdowns over the long session where practical.
- Don't repeat the defect audit.

## What to deliver

A short prioritised report in this thread: readiness for promotion, the most
valuable changes, what works and should be kept, and what needs real people.
Keep reproducible faults, design judgement and untested ideas apart. Merge
duplicate findings, rank the rest, and state the real subagent count and coverage.

**Review and recommendations only.** No gameplay changes, publishing, pushes
or pull requests.
