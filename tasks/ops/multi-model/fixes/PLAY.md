# Playing the seven fixes together

The seven fixes in [BUILD.md](BUILD.md) are merged at `16a8e978`. Each was
reviewed alone. Now play them together, as a player would, and find what only
shows up when they meet.

- Your sandbox has the combined build in `~/tgu`. Serve it with
  `pnpm run preview` (port 4173). Play with Playwright 1.66 and the real
  controls: click, tap and press what is on the screen. Don't call the game's own
  functions, and don't edit saves unless your card says so.
- Look at a screenshot before each decision and say what you read there, then do
  what it tells you to do. If the words send you somewhere useless, that is a
  finding.
- Software graphics are slow. Slow pictures aren't a finding. A test clock is
  allowed for long waits. Say when you use one.
- Nothing runs on the Pi except editing your notes. `boat exec` stops after 30 s
  unless you pass `--timeout <s>`, up to 600. For longer work use `--detach`.
  Keep helper files in your own checkout, never in the Pi's shared `/tmp`.
- Don't change the source, start other agents, push or open a PR. No production
  site, real accounts or secrets.
- Write `tasks/ops/multi-model/fixes/<card>/PLAY.md` in your checkout, at most
  500 words, uncommitted: what you did in order, then faults (steps, what you
  expected, what happened, how often), then what worked. Add at most ten JPEG
  screenshots under 300 kB. Compare with the older build only to decide whether a
  fault is new.
- Stop your sandbox, confirm it, and put every fault in your final message.
  Finding none is a useful result. Aim for 30 to 45 minutes.

| Card | Pilot |
| --- | --- |
| P1 | New guest, desktop 1440 × 900. Homepage, **Try a Moon landing**, crash once on purpose, **Try again**, land, step outside, back aboard, **Fly from Earth**, the whole lesson, then Autopilot to the Moon with **Time to fly** checked against a clock. Reload once during a burn |
| P2 | Guest on a phone, 390 × 844 and 844 × 390 by touch. Open a tagged Saturn link and a tagged Moon link like one from a Facebook post, fly on, then plain `/play`. Hold thrust from Earth orbit with the target the game suggests until it warns, stop, take the free tow. Repeat and ignore the warning, follow the words to **Earlier checkpoint**. Land on the Moon with little fuel |
| P3 | Hand flyer, desktop with keyboard, some of it at 844 × 390. Do the lesson badly: spin the ship, press **Execute next burn** too late, follow what it says. Then in a fresh Earth flight steer about for a minute and fly the whole manual Moon course, refuel at Far Lantern and land. Dock and leave a station, watching the save line throughout |
