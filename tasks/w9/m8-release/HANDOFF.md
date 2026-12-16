# W9 · Release controls and sound

The private branch starts at `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`.
I read the M8 assignment and interfaces at `56ff043e`. The lead approved
the additional change to `src/flight/journeyPanels.ts` separately.

- `fe714a39ab98f89e97eef33993aa68d2e960e2fb` accepts a matched trusted
  touch release on the same sound button. It cancels on drag out, capture
  loss or page departure and suppresses the emulated click. Mouse clicks
  still require a matching release. Trusted keyboard activation remains.
  Touch start stays available for scrolling the paused deck.
- `dfd9634b4cf6b15bc08c35ad1910264bc68dd0b5` handles a pause command
  between requesting the first journey panel and drawing it. It takes the
  ordinary return path, which restores focus and the prior pause. A
  presented dialog still owns its own Escape and confirmation handling.
- `3ade86f090fe7e1ca50d09735e96d67459b26a21` adds input regressions.
  No CSS, rendering, sound synthesis, settings, saves, clocks, hardware
  bindings or device-lab contracts changed.

## Pilot notes

Hold Space or open Controls and hold Thrust. Release that key or contact
to end its contribution. A second input can still be supplying thrust.
A touch on the sound choice leaves the first held pointer alone. With
keyboard focus on a sound button use Enter or Space. In compact flight,
open the speaker for the same choices. Escape dismisses the speaker.

Flight starts silent. Fly silent declines, Cancel stops startup and Mute
closes the device. There is no separate button labelled Disable. Volume
zero in Settings closes the device too. Raising it leaves flight silent.
Enable or Resume requires a fresh gesture. A device clock starting up
again does not grant permission. Pause, tab loss and context suspension
are different states. The Observatory keeps flight paused while open.

A standard gamepad needs neutral sticks and released buttons to arm.
Use the right trigger for throttle. After a disconnect, release and
centre before trying again. Check Gamepad in Settings for drift or an
unsupported mapping. Nonstandard layouts, denied browser access and
missing Gamepad APIs cannot provide this control. Other inputs remain
available. Settings → Key bindings lets the pilot swap flight keys.

## Reproduction and original failures

All logs and original PNGs remain on Boat `bx_b4q2mtk9` beneath
`/home/user/w9-m8`. Run from its `game` directory. The software renderer
used Linux WebGL2. No public preview, external upload or transfer to the
Pi. All package operations used Socket Firewall and the locked pnpm
version. The original install reused the cache for all 141 packages.

- On `725f63f7`, open Controls at 390 × 844, hold Thrust by mouse and
  tap Enable sound. WebKit delivered trusted touch down and up to Enable
  and sent the mouse click to Thrust. The phase stayed fresh for the
  entire 15 s assertion. See `first.log`, `first/` and the diagnostic test
  in `first-source/`. The failed run took 27.0 s. The first fixed rehearsal
  passed both engines in 18.4 s. See `mixed.log` and `mixed/`.
- On `3e52bdc0ecc7ee842255718d4a9be578b4b3c68c`, press Comma down,
  Escape, then Comma up. WebKit delivered both trusted keydowns to the
  canvas and left Settings open. Chromium reached the dialog in time.
  Injecting Escape during the opening key event reproduced the loss in
  both. See `same-preview.cjs` and `same-preview.log` (15.9 s).
  `escape-server.log` and `escape.log` retain the first failed probe
  launch when another Vite preview owned the project. The successful
  probe used that existing local preview.

## Combined release checks

The first integration at `3e52bdc0` includes W7 and `fe714a39`. The
frozen install took 1.2 s. All three TypeScript targets and production
build passed in 37.7 s. The following commands used that same static
output. The logs have the directory names below plus `.log`.
The Chromium sound cases use a headed browser under Xvfb. Run WebKit
separately outside Xvfb.

```bash
sfw pnpm install --frozen-lockfile
sfw pnpm run build
xvfb-run -a sfw pnpm exec playwright test -c tests/m6-sound/playwright.config.ts --project=chromium tests/m6-sound/flight.pw.ts tests/m6-sound/guidance.pw.ts --output=../sound-ch
sfw pnpm exec playwright test -c tests/m6-sound/playwright.config.ts --project=webkit tests/m6-sound/flight.pw.ts tests/m6-sound/guidance.pw.ts --output=../sound-wk
sfw pnpm exec playwright test -c tests/m7-pilot/playwright.config.ts -g 'switches|flight sound' --output=../pilot
sfw pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts -g 'second contact' --output=../lesson
```

- Chromium passed four cases in 128.4 s. WebKit passed two in 28.0 s
  with two Chromium-only skips (actual tab focus loss and CDP swipes).
  Both completed ordinary flight, survey, powered cockpit, pause, volume
  zero, restart, mute and compact guidance with the lesson open. The
  measured master peaks during powered cockpit were 0.06066 and 0.07679.
  Both read zero during pause. The real tab-loss case required Resume.
- Both engines passed the four pilot cases in 112.0 s. The 1024 × 640
  desktop at scale 0.5 shows the paused Observatory route in
  `before.png`, `observatory.png` and `after.png`. Manual pause,
  black hole, paused return and a device clock restarted without fresh
  consent all measured zero. Explicit Resume measured 0.00295 in Chromium
  and 0.00240 in WebKit. The 390 × 844 touch route swaps F and V,
  checks pad neutral, reloads and enters cockpit with F. See
  `preferences.png`, `bindings.png` and `pad.png`.
- At 1024 × 768 both lesson cases passed in 52.2 s. Skip worked with
  Thrust held. Replay worked after release. The existing lesson fixture
  schedules simulation ticks and uses real browser events.

## Final integration

The lead combined all W9 production and test changes in
`622d15557721913c04584e4519c484633b4f9007`. Those paths match
`3ade86f0` exactly. The frozen install passed in 1.0 s, scoped Prettier
in 1.5 s, scoped ESLint in 1.6 s, 90 tests in 15 files in 7.5 s and
the three strict TypeScript projects in 35.8 s. Vite built the
production output in 2.1 s with the existing large-chunk warning.
See `final-{install,format,lint,unit,types,vite}.log`.

```bash
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/audio/flightSound.ts src/flight/journeyPanels.ts tests/m8-input
sfw pnpm exec eslint --max-warnings 0 src/audio/flightSound.ts src/flight/journeyPanels.ts tests/m8-input
sfw pnpm exec vitest run src/audio src/core/input-pads.test.ts src/core/settings.test.ts src/flight/actions.test.ts tests/m6-guide
sfw pnpm run typecheck
sfw pnpm exec vite build
sfw pnpm exec playwright test -c tests/m8-input/playwright.config.ts --output=../input
sfw pnpm exec playwright test --workers=1 --project=chromium --project=webkit tests/e2e/compact-flight.spec.ts:103 tests/e2e/compact-flight.spec.ts:108 tests/e2e/pause-credits.spec.ts:34 tests/e2e/pause-credits.spec.ts:127 tests/e2e/gamepad.spec.ts --output=../compact
```

The 390 × 844 input suite passed 11 cases in 107.4 s. See `input.log`
and `input/*/held.png`. Both browsers completed the following checks.

- Hold Thrust by mouse, tap Enable, suspend the real AudioContext, tap
  Resume and Mute. One closed context. Thrust held at 100% until the
  mouse release and then returned to 0%.
- Reject a scripted gesture, drag out and back, and loss of mouse
  capture. Accept the next deliberate tap. A double click on Mute
  cannot grant fresh permission to the replacement Enable. Space and
  Enter still work on focused buttons.
- Hold Space through Fly silent and a cancelled pending unlock. Confirm
  fuel is spent and the physical key release stops thrust. Disconnect
  and reconnect a simulated standard pad while holding Space, then
  release and centre. Disconnect the pad alone and check zero thrust.
- Close Settings with Comma and immediate Escape, then repeat Escape
  while held. On an already paused flight, inject Escape during the
  actual New & saved flights choice before the next draw. Close a
  presented Settings dialog with real Escape. Verify retained pause,
  restored canvas focus and explicit resume.

Chromium also passed a simultaneous two-contact touch drag off Enable,
return, release and fresh tap over continuous Thrust. This CDP case is
the one WebKit skip. WebKit used the actual mixed mouse and touch route.

For the explicit decline, run `node ../decline.cjs` against the
production preview at 127.0.0.1 port 4173. Both browsers passed in
30.7 s. With Thrust held by mouse, tapping Fly silent created zero
audio contexts, left the control held at 100% and allowed the mouse
release to return it to 0%. See `decline.log` and `decline-*.png` at
390 × 844, DPR 1, Low, WebGL2 with default settings.

All ten selected compact, credits and pad regressions passed in 93.9 s
(`compact.log`). This includes rotated credits, focus and Escape,
absence of the optional entry readout, guidance with Moon in frame and
two-pad handover. The compact fixtures run on the dev server. Credits
and gamepad run against production. I verified all 43 PNG checksums
in `originals.sha256` on Boat, including the initial failed capture.

## Limits and teardown

Browser automation used emulated touch, real browser mouse and keyboard
events, a simulated standard gamepad and software graphics. Two
simultaneous touch contacts were emulated only via Chromium CDP. Browser
WebKit on Linux does not establish Safari, iOS or native device behavior.
No physical controller, OS audio interruption, hardware GPU timing,
human listening, separate assistive-technology device, independent
visual review or release approval is claimed. The rapid Escape guard
applies to the ordinary journey, outside the isolated self-test. A
remapped pause command follows the same pre-presentation route.

The final Boat checkout was clean at `622d1555`. I ran
`boat stop bx_b4q2mtk9 --exact` and verified the completed stop
at 19:48:44 UTC on 16 December 2026. Boat reports stopped, with
snapshot generation 80, `54a169b5-c258-4739-81c0-bfb730bffda0`,
completed and verified at 19:48:44.168 UTC.
