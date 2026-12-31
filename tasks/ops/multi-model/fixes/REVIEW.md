# Reviewing a fix

You are the independent reviewer. The builder says that the fix works. Your job is
to find out where it doesn't. Read AGENTS.md, [BUILD.md](BUILD.md) with the card,
the diff, and only then the builder's handoff. The base is `9280d61d`.

## Look for, in this order

1. **Harm.** Saved progress lost or put at risk, a flight made worse, a safety
   warning hidden, a player stuck, a change in physics or in Autopilot's flights.
2. **False words.** Try each new sentence in every state where it can appear. Is
   it true there? Would a new player do the right thing after reading it?
3. **The card.** Every numbered point is done, and nothing beyond it.
4. **Regressions.** Other callers of the changed code, old saves, phone layouts at
   390 × 844, 844 × 390 and 320 × 568, keyboard, screen reader names, focus.
5. **The tests.** Undo the fix in your sandbox. Do the new tests fail? Would they
   catch the mistake that you'd expect someone to make next?

Reproduce what you report on the running game or with a failing test on the real
code. Say what you did, what happened and how often. Keep confirmed faults,
suspicions and preferences apart. Skip one-pixel and wording taste points, and
don't ask for anything the card leaves out. Approving a good fix quickly is a
useful result.

## How

- Your sandbox has the fix built in `~/tgu`. Run everything there and nothing on
  the Pi. `boat exec` stops after 30 s unless you pass `--timeout <s>`. Copy files
  with `boat scp`. Never use `sfw`. Run independent checks at the same time.
- The fix's commit is in your checkout's Git database: `git show <sha>`.
- Don't change the source. Don't start other agents, push or open a PR.
- Aim for 20 to 40 minutes.
- Write `tasks/ops/multi-model/fixes/<card>/REVIEW.md` in your checkout, at most
  400 words, and leave it uncommitted. Start with **Approve**, **Approve with
  small corrections** or **Changes needed**. For each correction give the file and
  line, the reproduction and the smallest change that would do.
- Stop your sandbox and confirm it. Put the whole verdict in your final message.
