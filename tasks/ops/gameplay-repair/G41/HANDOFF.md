# G41 · Steering from a powered hover

> **Later changes**
> This is the first hover fix. The steady-hover restriction described
> below was replaced by [trim during braking](../G47/HANDOFF.md).
> See [Stop rotation](../G48/HANDOFF.md) and the [current Level indicator](../lead/touch-recovery.png).

I reproduced the Moon loss on `a5e817d4` in Boat `bx_ygraapsy`. The
input sampler replaced the last assisted throttle with a neutral
trigger before the landing controller switched to Manual.

## Measured replay

The [before and after traces](replay.csv) use the Sandbox ship, seed 1,
15° N, 112° E. Fly Rate for 120 ticks, pitch for 15 ticks at the
normalised value of a 0.20 stick deflection, then centre it. Time starts
at the deflection. Each step is 1/60 s.

* Before the fix the first steering tick cut 16.2144% to zero. The ship
  hit the surface after 5.57 s at 9.03 m/s down.
* With the fix the first steering tick gave the pilot Manual at the
  same 16.2144%. Six seconds later the gap was 25.016 m, upward speed
  0.009 m/s, tilt 1.24° and drift 0.103 m/s. The ship spent 48.11 kg.
  The pitch rate remained 0.00368 rad/s after release. In a separate
  run, choosing Level at six seconds reduced spin to 0.00007 rad/s
  and tilt to 0.02° over the following ten seconds.

## Handoff to the pilot

The landing controller keeps a Rate setting only from a powered free
hover with zero targets and the deck's hover limits. Vertical speed and
drift must each be below 0.08 m/s and tilt below 5°. This excludes a
braking burn on the way to zero rates. Level carries the pilot's trim.
Steering still releases attitude guidance immediately. Manual throttle
stays fixed while fuel, mass, drift and attitude continue to change.
Level damps rotation. Rate can resume speed control.

* [Desktop keyboard](keyboard-trim.png) shows the takeover from Level
  after W. Space takes over the engine and release returns to zero.
* [Phone steering](phone-stick.png) shows L3 with pitch in Rate.
  [Stop rotation](phone-level.png) shows the response to the left
  trigger. On short phones the temporary hint replaces the gauge,
  leaving throttle, Cut and Level visible.

## Verification

The production build, TypeScript and scoped ESLint and Prettier passed.
All 118 cases passed across flight actions, landing journeys, gamepad
input and Autopilot. Coverage includes a fresh first tick, pause and
resume, warp refusal, direct thrust and release, same-tick Cut, dry
tanks, contact, launch, ascent, settling, braking, local approach,
orbital descent and armed burns.

All 15 landing-holds cases passed on the final production build across
Chromium, Chrome and WebKit. The screenshots are from Chromium at
1280 × 720 and 320 × 568. The checks use low detail, software graphics,
touch emulation and a standard pad supplied through the browser Gamepad
API. Physical pads and native phone hardware remain untested. No save
format, input mapping, force model or dead zone changed.
