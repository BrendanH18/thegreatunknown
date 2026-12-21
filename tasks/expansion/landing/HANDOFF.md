# Ordinary surface flight

Open [Flight Guides](../../../README.md#flight-guides) for the controls.
[The task card](../landing.md) links responsibilities to each Boat lease.
The individual handoffs cover [placement](start/HANDOFF.md),
[terrain](map/HANDOFF.md), [contact](gear/HANDOFF.md),
[flight assists](pilot/HANDOFF.md), [controls](deck/HANDOFF.md)
and [rendering](view/HANDOFF.md).

## Journeys verified on Boat

- From 104 km over the Moon, brake to a low hover, land, settle,
  lift off and reach a bound orbit with the same ship and remaining fuel.
  In a second test coast from 25 m, trim the throttle by hand with the
  attitude and rate assists off and save on contact. A third sends a
  parked flight through the server compressor, streamed reconstruction,
  history checks, terrain verification and a fresh contact world before
  climbing to orbit. Altering the site or saved velocity rejects the load.
- Practise on 27 Solar System targets with seed 1. Earth and Mars tests
  include staying landed, saving in air, resuming the ship and launching.
  Coverage includes exhausted fuel, unsafe sites, a lost engine download,
  elapsed time, controls and a failed approach.
- The integrated camera candidate `09028d7e` passed 2,169 tests,
  lint, formatting, types, build and notices. Three environment-dependent
  checks run separately. The five-browser cold delivery check passed,
  as did the local HTTPS host checks. Eighteen landing, menu and Saturn
  cases passed across Chromium, Chrome and WebKit. On Railway Dev the
  same candidate passed origin checks, a Mars impact with recovery, and
  a Moon landing with local save, phone-sized reload and liftoff.
- For the subsequent recovery change, 29 gear and journey tests passed,
  including a refused download and a timed-out attempt. Chromium with
  Rapier blocked remained in flight and climbed out manually. The three
  rendering tests include repeated crossings of the Earth material cutoff.
- The recovery candidate `8575a257` passed 2,171 tests with three optional
  cases run separately, 18 deck checks, type checks, lint, format, notices
  and a cold load in five browsers. The largest transfer was 3.58 MB.
  All three landing journeys passed on Railway Dev. A separate interrupted
  download probe landed after **Retry gear** in Chromium and WebKit.
- A paused Moon approach can now recover its near view after an interrupted
  request without pilot input. The browser test checks that the gear is
  rendered while the flight remains paused. Focused tests cover the switch
  from Earth to another body, cockpit lamps and framing through touchdown.
- On Railway Dev the first retry still hit a cached failure in stable
  Chrome 151. The application now retries the exact built module at
  a fresh URL. The interrupted-view case passed in both Chrome and
  Chromium on Boat. In Chrome a rejected gear prefetch was followed by
  a second successful fetch, touchdown, a save, phone-sized restore and
  powered launch. No reload was needed to recover either download.

## Production verification

PR #15 passed 18 checks. The squash on main, `de23a79e`, has the same
tree as `e0154b5d`. Microsoft returned 403 during the WebKit runner's
Ubuntu setup. The isolated input suite passed on Boat, then the retry
passed on the hosted runner. All nine jobs on main passed. Railway
had skipped the initial rollout, so the lead deployed the exact main
commit with the existing settings. Deployment `8b89f3c5` logged the
private storage write, read and removal.

The lead checked the build ID, worker isolation, introductory flight
and self-test over HTTPS at both [the primary site](https://thegreatunknown.space)
and [the guest address](https://thegreatunknown.up.railway.app).
On the primary site Chrome verified the failed landing, paused download
recovery, powered climb on gear failure and the Moon landing with a
phone-sized touch restore and takeoff. These used a guest in a disposable
browser profile. The test did not operate a real player account.

## Reproduce

Use the project checks in the workflow. Focused runs on a built checkout
with the pinned browsers include

```sh
pnpm exec vitest run tests/landingJourney.test.ts src/physics/landingGear.test.ts
xvfb-run -a pnpm exec playwright test -c tests/landing-deck/playwright.config.ts --workers=1
LANDING_CAPTURE=1 xvfb-run -a pnpm exec playwright test tests/e2e/landing-flight.spec.ts --workers=1
```

Live captures go to the ignored `artifacts/expansion/landing/live`
directory. They use Low at half render scale on software graphics. The
distant horizon can show steps in that setting. Actual hardware frame
rates and native iPhone and iPad Safari remain unmeasured.

## Flight limits

Sites use the flight terrain and seed. Earth uses a checked dry footprint
and the spherical sea-level datum. The guided Earth Return remains a
separate mission with its own detailed terrain. The local rock scatter
is decorative. The ground rotates in real time while parked. No orbital
time warp is offered on the pads. Pace can help the gear settle after
load on low-gravity moons. Assisted ascent needs a viable orbit, enough
fuel, and vacuum or thin air. A full stock tank cannot reach Earth orbit
from ground level. A surface mark guides the pilot by bearing and range.
No command relocates the current ship to a marked site.
