# Multi-model gameplay pass · 30 December 2026

**After this pass:** the owner has queued one more phase, a player's review
that prioritises Claude. Start it as soon as this pass is signed off. See
[FOLLOW-UP.md](multi-model/FOLLOW-UP.md).

The owner asked for a pass like the one that ended in #49, run with Claude
Opus 5.6 High, Codex GPT-6.3 Astra xhigh and Gemini Neon medium. Look at
the whole game at `891ea1cc`, reproduce what is wrong, fix it, and have a
different model check each fix. The [last repair handoff](gameplay-repair/HANDOFF.md)
and the [earlier review](basic-play/HANDOFF.md) show the standard of evidence.

## The question

Would a new pilot or a returning pilot trust this game? Compare what the
player is told with what the ship, the controls and the saved flight do.
The last pass spent most of its effort on low-gravity landings and survey
moons. Spend yours on what an ordinary player meets, and on parts of the
game nobody has looked at recently.

## What counts as a finding

1. **Broken.** Progress lost, flight stuck, crash, wrong physics, a control
   that does nothing or does something other than its label.
2. **Misleading.** A number, message, objective or prompt that disagrees
   with the state of the game, or advice that fails when followed.
3. **Rough.** Overlap, clipping, unreadable text, a dead end or a step an
   ordinary player would not work out.

Every finding needs a reproduction on the running game or a failing test
on the real code, starting from a state a player can reach. Give the exact
steps, what you expected, what happened, how often it happened out of how
many tries, and the source line responsible. Keep these separate:

- **Confirmed**: you reproduced it.
- **Suspected**: you read the code and could not reproduce it.
- **Preference**: you would have designed it differently.

Try to disprove each confirmed finding before you report it. Ask if the
test harness, software rendering or a synthetic state caused it. A short
list of real problems is worth more than a long one. Finding nothing in an
area is a useful result. Say what you covered and what you did not.

Skip limits already listed under [Limits before promotion](gameplay-repair/HANDOFF.md#limits-before-promotion),
microscopic contact tolerances, one-pixel differences, dependency updates
and requests for new features. Performance on software graphics is not
evidence about real hardware.

## How to work

- Review cards do not change `src`, `public`, `tests` or `tools`. Write only
  under `tasks/ops/multi-model/<card>/` in your own checkout.
- Do not install, build, test or open browsers on the Pi. Everything runs in
  the Boat sandbox named in your task, through `boat exec <id>`. The game is
  at `~/tgu`, already installed and built at `891ea1cc`. Do not run `sfw`.
- `boat exec` returns JSON with the output in `stdout`. For work over four
  minutes use `--detach` and check it with `--status <pid>`. Copy files with
  `boat scp`. See [the reference](../../ops/BOAT.md).
- Serve the build with `pnpm run preview` (port 4173). Play it with
  Playwright 1.66 in Chromium, Chrome, WebKit or Firefox. Click the real
  controls. `tests/e2e/lowDetail.ts` and `tests/e2e/first-flight.spec.ts`
  show how to start a flight quickly and how to fake an account.
- Split slow work into independent parts and run them at the same time,
  within the four vCPUs. Keep a probe script to about a minute unless the
  answer needs a longer flight.
- Use fresh synthetic profiles. No production site, real accounts, secrets
  or paid services.
- Your sandbox stops itself. Extend it with `boat extend <id> --ttl <seconds>`
  only while you are using it, and `boat stop <id>` when you finish. Do not
  create others without asking the lead.
- Keep helper scripts in your own checkout, never in the Pi's shared `/tmp`.
  Two reviewers overwrote each other's helper there.
- Do the work yourself. Do not start subagents, commit, push or open a PR.
- Aim to finish within an hour.

## What to hand back

Write `tasks/ops/multi-model/<card>/FINDINGS.md` with the confirmed findings
ordered by harm to the player, then suspicions, preferences and coverage.
Keep at most eight screenshots, each under 400 kB, beside it. Finish with a
message that contains the confirmed findings in full, because the lead
reads that first.

## Review cards

| Card | Model | Scope |
| --- | --- | --- |
| M01 | Opus | Returning pilot: autosave, resume, modes, backups, files, several tabs, interruption |
| M02 | Astra | New pilot on desktop: homepage to a Moon sample and back, played with real controls |
| M03 | Neon | New pilot on a phone: the same first hour by touch, portrait and landscape |
| M04 | Opus | Instruments against the simulation: orbit, forecasts, burns, time warp, Autopilot |
| M05 | Astra | Manual flying: keyboard, touch, pad, landing, walking, pause, settings |
| M06 | Neon | Every panel and screen against the art direction, on five screen sizes |
| M07 | Opus | Progression: missions, upgrades, stations, jumps and money over a long campaign |
| M08 | Astra | The Great Unknown and Sandbox, played from a fresh start |
| M09 | Astra | Accounts on two devices: signup, transfer, offline play, conflicts, expiry |
| M10 | Neon | Every instruction and promise in the game and site against what happens |
| M11 | Opus | Earth Return, Observatory, shared links, photos, Atlas, journal and page lifecycle |
| M12 | Neon | A careless player: wrong order, double taps, open panels, interruptions |

## Repairs

The lead groups accepted findings from the [triage list](multi-model/TRIAGE.md)
into repair cards that touch separate files. For a repair:

- Reproduce the finding first with a test that fails on the current code.
  Put it in the existing suite for that area when there is one.
- Make the smallest change that fixes the cause. Reuse what the game already
  has. No refactoring, new dependencies or new features.
- Keep saves, public links, stored keys and other modules' interfaces as they
  are. Ask the lead when a fix needs any of them to change.
- Edit in your checkout on the Pi and copy the changed files to your Boat
  sandbox with `boat scp`. Run type checks, lint, `prettier --check` on the
  changed files, the related unit tests and the related browser tests in
  Chromium and WebKit there. Run independent checks at the same time.
- Commit on your own branch when the checks pass. Do not push. Write
  `tasks/ops/multi-model/<card>/HANDOFF.md` with what changed, the failing
  and passing results, before and after screenshots for visual work, and
  remaining risks.
- A reviewer from a different model then tries to break it.

| Card | Builder | Reviewer | Findings |
| --- | --- | --- | --- |
| R01 | Neon | Astra | M03.1, M03.2, M03.3, M06.1, M06.3, M06.5 |
| R02 | Opus | Astra | M05.1, M05.2, M05.3, M05.7, M10.1, M03.4 |
| R03 | Opus | Astra | M07.1, M07.2, M07.3, M07.4, M02.1 |
| R04 | Opus | Astra | M04.1, M04.2, M04.3, M05.5, M05.6, M12.1, M02.2 |
| R05 | Astra | Opus | M09.1, M09.2, M09.3, M09.4, M09.5, M01.3 |
| R06 | Astra | Opus | M01.1, M01.2, M01.4 |
| R07 | Neon | Opus | M10.2, M10.3, M10.4 and its suspicions, M06.2, M12.2 |
| R08 | Astra | Opus | M08.1 |
| R09 | Opus | Neon | M11.1, M11.2 |
