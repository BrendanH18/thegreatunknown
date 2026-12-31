# Player-experience review · brief

Would a player keep going, and recommend the game to someone else? The plan,
cards and deliverables are in [FOLLOW-UP.md](../FOLLOW-UP.md). The defect pass
is finished. Don't repeat it. Review and recommendations only: no changes to
the game, no commits, pushes, pull requests or publishing.

## Rules for everyone

- Work only in your own checkout, under `tasks/ops/multi-model/experience/<card>/`.
  Never write to the Pi's shared `/tmp`. Do the work yourself, without subagents.
- Nothing is installed, built, run or opened in a browser on the Pi.
- No production site, real accounts, secrets or paid services. Use fresh
  synthetic profiles.
- Judge what a player can see. Read source only to answer a question that the
  evidence raises, and say when you did.
- Write plainly. Keep these apart: **fault** (reproducible), **judgement**
  (design opinion, with evidence) and **untested idea**.

## Operators (O1 to O4)

Play like the person on your card. You describe what happened. The reviewers
judge it.

- The game is built at `~/tgu` in the Boat sandbox named in your task. Use
  `boat exec <id>` (JSON, output in `stdout`; `--detach` for long work) and
  `boat scp`. Serve it with `pnpm run preview` on port 4173 and drive it with
  Playwright, under `xvfb-run -a`, through the controls that a player sees and
  uses. See [BOAT.md](../../../../ops/BOAT.md). Extend your lease only while you
  use it, and stop the sandbox at the end.
- **Play in real time.** Don't install the test clock, call game internals,
  edit saves or teleport. Use only the time warp, Pace and Autopilot that the
  game offers. Decide the next step from what is on the screen, not from the
  source or the test suite. Keep one browser session open for as long as your
  card's journey does, and look at the screen often.
- Software graphics are slow. Use the Low preset if you need to, and record
  the preset and frame rate. They are not evidence about real hardware, but
  a change over time is.
- Write `TIMELINE.md` as you go, one row for each step: real time since the
  start, game time, what the screen asked for, what you did and what happened.
  Quote the words on the screen. Mark each wait and its length, each mistake
  and how you recovered, and each moment where the next step wasn't clear.
- Take a screenshot at each decision, surprise, reward, failure and new place.
  JPEG, at most 200 kB, 40 to 70 in all, named `NN-what.jpg` in order. Refer to
  them in the timeline. Export the save at the main decision points when the
  game offers it.
- End `TIMELINE.md` with facts: total real and game time, time spent waiting,
  what was earned, how far you got, and anything you could not do.
- Hand over in stages. As soon as the first half hour is written up, keep it
  complete and readable in your folder, because reviewers may start on it.

## Reviewers (P01 to P16)

- The operators' captures are in the folder named in your task. Look at the
  pictures, not only the timeline. Check each claim against them. The operators
  are models driving a browser: trust what they saw, not how they felt.
- Read the game's own words where your question needs them: `public/about.html`,
  `src/ui`, `src/game`, `README.md`, [ART_DIRECTION.md](../../../../docs/ART_DIRECTION.md).
- You don't run the game. If one missing fact would change your conclusion,
  name it.
- Form your own view first. Don't read other reviewers' reports, except P15
  and P16, who get the draft report.
- Aim for 10 to 15 minutes. Write `REPORT.md`, at most 700 words:
  1. The answer to your question, in two or three sentences.
  2. Up to five points, the most valuable first. For each: what a player meets,
     the evidence (picture or timeline row), who it affects, what you recommend,
     and rough effort (small, medium, large).
  3. What works and should be kept.
  4. What you can't tell without real people.
- Your final message repeats points 1 and 2 in full.

### Reading the captures

- The evidence is not in Git. Read it at the absolute path in your task, and
  don't write there. Name pictures as `O2/38-overshot.jpg`.
- **Waits at 1× look longer than they are.** Software graphics run at two or
  three frames a second, and the game clock falls behind the wall clock. A
  countdown of 60 game seconds took about 170 real seconds. On an ordinary
  computer it takes about 60. Judge 1× waits by the game clock on the screen,
  and time spent in menus or reading by the wall clock. Slow frames say nothing
  about how the game looks in motion.
- That applies to O2, whose clock ran at about a third of real time. P08 checked
  O1 against its countdowns: it ran at real speed, so its waits stand. O3 ran
  about 10% slow.
- Operators read and act faster than people do, and they take notes in between.
  Their times are lower bounds for reading.
