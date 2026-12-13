# W9 flight audio

Call `createAudio(random)` with the W1 generator. Call `unlock()` directly
in a gesture, then `update(session, realSeconds)` every presentation frame,
including pause changes. The first update supplies volume. Cues before
unlock or while muted are discarded. A denied resume can retry on the
next gesture. Dispose when replacing the session.

All sound is synthesized here. The score uses the audio clock and separate
seeded draws from the hull noise. It changes voicing and pacing on burns
and adds an upper response to scanning or rails. Chase and photo retain
music and UI cues. Their physical layer contains only airflow, calculated
from dynamic pressure in the co-rotating atmosphere. Cockpit propulsion
uses commands gated by fuel. Individual valve duty, automatic corrections
and exact thrust are unavailable in A003. Panning and hull modes are artistic
approximations. Pause fades the output while scheduled notes age.

## Boat evidence

Run `pnpm run test` and `node src/audio/probe.mjs` after the pinned install.
The probe serves an isolated local fixture and uses a real button click.
See ignored `artifacts/w9/mix/` for checks.log, browser.log, stereo flight.wav
and spectrum.png. The 26 s Chromium render starts with two RCS taps, burns
at 3 s, switches outside at 6 s, enters air at 9 s, pauses at 13 s and
returns to the score with a discovery cue. Peak 0.489, RMS 0.048 full scale.

Chromium 160, WebKit 27.2 and Firefox 162 on Linux returned zero physical
samples in chase and photo vacuum and after the transition fade. Concurrent
burn, RCS, airflow, score and jump cue peaked below 0.50 in all three.
No page or console errors. Timings cover a synthetic burst of 10,000
updates and cues, excluding audio-thread cost. Root hookup, hardware
listening levels and native Apple interruption behavior remain unverified.
