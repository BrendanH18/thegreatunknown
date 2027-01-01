# Seven fixes before promotion

The owner approved these on 31 December 2026: the seven changes under "Before
promotion" in [the player-experience report](../experience/REPORT.md). Build
those and nothing else. The plans they came from hold more ideas. Leave them out.

## Rules for builders

- Read AGENTS.md, this file, your card, and the evidence and plan it names.
- Reproduce the problem first, with a test that fails on the current code. Put
  it in the existing suite for that area.
- Make the smallest change that fixes the cause, in the style of the code around
  it. No new dependencies, refactoring, save formats, cloud changes or physics.
- Player-facing words are short, plain and true, in Canadian spelling. If a word
  given here would be false in some state, say something true instead and tell
  the lead.
- **Edit only the files your card owns.** Other agents are changing the rest now.
  If you need a line of wiring elsewhere, keep it to that line and list it in
  your handoff. Tests that quote words you change are yours to update, but only
  those lines.
- Don't edit README.md, INTERFACES.md, DECISIONS.md, PLAN.md, PROGRESS.md or
  AGENTS.md. Put the exact text you propose for them in your handoff.
- Edit in your own checkout on the Pi. Run everything in your Boat sandbox: no
  installs, builds, tests or browsers on the Pi. The game is in `~/tgu`, built.
  Copy files with `boat scp`. `boat exec` stops after 30 s unless you pass
  `--timeout <s>` before the id. Never use `sfw`. Extend with
  `boat extend <id> --ttl <s>` only while you need it.
- Before you hand over, run in the sandbox, side by side where you can: type
  checks, lint and `prettier --check` on the changed files, the related unit
  tests, and the related browser tests in Chromium and WebKit. Look at the real
  screen at 1440 × 900, 390 × 844 and 844 × 390.
- Commit on your own branch with a plain message. Don't push, and don't start
  other agents. End commit messages with
  `Co-Authored-By: Codex GPT-6.3 Astra <noreply@openai.com>`.
- Write `tasks/ops/multi-model/fixes/<card>/HANDOFF.md`, at most 400 words: what
  changed, the failing and passing test results, files touched outside your
  list, proposed document text, and what you did not test. Add at most six JPEG
  screenshots. Commit it too.
- Stop your sandbox and confirm it. Your final message gives the commit SHA, the
  checks with their real results, and anything the lead must decide.

## Cards

| Card | Owns |
| --- | --- |
| F1 Moon landing link | `public/about.html`, `public/home.css`, `src/ui/flightMenu.ts`, `src/ui/landing.ts` and its styles |
| F2 Manual Moon course | `src/physics/lunarPlan.ts`, `src/ui/lunarDraft.ts`, `src/ui/orbit.ts` |
| F3 Burns with no time to turn | `src/flight/planning.ts`, `src/ship/guidance.ts`, `src/game/tutorial.ts`, `src/ui/lesson.ts` |
| F4 Saving words | `src/flight/flightProgress.ts`, `src/core/contracts/runtime.ts`, `src/flight/actions.ts`, `src/ui/index.ts`, `src/ui/flightSpace.css`, `src/ui/entry.css`, `src/ui/glass.ts` |
| F5 Fuel warnings and the tow | `src/game/guide.ts`, `src/game/campaignHint.ts`, `src/physics/meeting.ts`, `src/flight/portControl.ts`, `src/ui/portPanel.ts` |
| F6 Trip minutes | `src/ui/autopilot.ts`, `src/ui/autopilotPrograms.ts`, `src/ui/guidance.ts` and its styles |
| F7 Links with tags | `src/core/spot.ts`, `src/ui/locationNotice.ts`, `src/flight/play.ts`, `src/main.ts` |

### F1 · Try a Moon landing

Evidence: P01, P05, P14, `experience/links/RESULT.md`. Plan: D01, "The smallest
version", steps 1 to 3 only.

1. On the homepage "Step onto the Moon" becomes the first feature, with a text
   link under its paragraph: **Try a Moon landing**, to
   `/play?seed=1&body=moon&lat=15&lon=112`, at least 44 px high, and the note
   "Start 25 m up, no account needed. Saves as your Sandbox flight." The picture
   stays unlinked. The page's own script stays as it is.
2. After a crash, **Try again** is gold and first only when this flight has no
   save, checkpoint or recovery copy of its own. That is D04's rule, rows 29 and
   30. Gold must never lead away from saved progress.
3. Landed on the Moon in Sandbox, the panel gains one quiet line, **Fly from
   Earth**, to `/play?intro=1`. Check it with and without an Earth flight.

### F2 · The manual Moon course

Evidence: P22, E1, O2-checks. Plan: D02, only the parts named here.

1. Allow 250 kg of fuel used for steering in every fuel check of the course, not
   only the first. Prove with the existing course flights that a pilot who
   steered for a minute (about 73 kg) and one who used close to 250 kg still
   reach a safe lunar orbit. If 250 doesn't hold, use the largest value that
   does and say so.
2. At the first burn, say that it is meant to pass the Moon at a distance and
   that a second burn closes the gap.
3. After capture, say that landing needs more fuel and where to get it: Far
   Lantern, under Flights → Space stations. The course itself ends in orbit.
4. When the course no longer fits, say that Autopilot can still fly to the Moon,
   when that is true.

Not included: the course from the lesson's orbit.

### F3 · A burn with no time to turn

Evidence: P32 point 3 and `experience/O12-missed/RESULT.md`.

**Execute next burn** must refuse a burn that the ship can't line up for before
ignition, say why, and lead to a later one. From 130° off, 17 s was too short
twice out of twice and 30 s was enough twice out of twice. An aligned ship with
16 s must still be allowed. Work the turning time out from the real angle, spin
and turning limits that guidance itself uses, not from a fixed number. Refusing
a burn that would have worked is as bad as accepting one that fails, so measure
both errors over angles from 0 to 180°, still and spinning, with full and nearly
empty tanks. In the lesson, use its own way back to a later burn. Autopilot's own
burns must behave exactly as before.

Also replace "The manual Moon course needs a fresh flight. Return to decline."
in `tutorial.ts` with "You can still go to the Moon afterwards. Return to
decline.", and make "Missed ignition" say what happened.

### F4 · "Saves after this burn"

Evidence: E3 point 9, P02 to P04, P25. Plan: D04, rows 4 to 11, 20 and 22 only.

During a normal burn, landing, climb or docking the save line says when the
flight will save, in the ordinary colour. Amber stays for rewards that a reload
would lose, and for every cause the game can't name. Never promise a save that
might not follow. Leave "Rewards unsaved" alone: it shows for about 0.1 s.
DECISIONS.md says: "Show that autosave has paused before a survey. Warn of losing
earned rewards only when the checkpoint actually lacks them." Keep both true.

### F5 · Fuel warnings and the tow

Evidence: P26 points 1, 2 and 5, and O6.

1. Warn during a burn by hand, on the path to trouble and not at 0 kg. A pilot
   who holds Thrust from the first orbit passes escape speed at about 5,800 kg
   and loses the free tow there. Tell them while they can still stop and be
   towed, with time to react at full thrust. "Leaving Earth · Cut engine" is the
   tone. It must not appear in a planned or Autopilot burn, or when the pilot has
   a target that such a path serves. Name the real body.
2. Show low fuel during burns too, and keep "Fuel empty" up with the way out for
   as long as the tank is empty.
3. When the tug can't reach the ship, say so in words an empty ship can use:
   too fast, or too low. Offer **Earlier checkpoint** right there, but only when
   one exists. When none exists, don't mention it.

### F6 · Real minutes

Evidence: E3 point 7. Plan: D05, "Time to fly" and "Burn left" only. No Pace.

1. In the Autopilot quote, a row **Time to fly**, in whole minutes rounded
   outward, such as "8–11 min". Use D05's estimate with E3's correction of five
   minutes instead of three, and check it against the nine trips E3 measured.
   When no honest estimate is possible, leave the row out.
2. While a burn fires, "Duration 223.8 s" becomes "Burn left", counting down in
   game seconds and never below zero. Before ignition it stays the duration.

### F7 · Links with tags from posts

Evidence: O16.

1. A location or Observatory link with known campaign tags goes straight to its
   place, and the address bar ends up clean. Add `igsh` and `ref`, and any other
   tag that a major social app, newsletter or launch site adds today, naming a
   source for each in your handoff.
2. With an unknown extra key, still offer **Open clean link** when what remains
   is a valid place, so nobody is stuck.
3. Keep the game's own options, device test addresses, length limits, duplicate
   key checks and every world and terrain check as they are. A tag's value is
   never shown, stored or sent anywhere.

## Then

Claude Opus 5.6 High reviews each fix in its own checkout and sandbox. The lead
merges the approved ones, runs every suite on the combined build, and has the
combined game played and signed off before showing it to the owner.
