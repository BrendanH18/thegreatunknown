# Browser checks on main · 31 December 2026

[Checks on `2bb254b2`](https://github.com/BrendanH18/thegreatunknown/actions/runs/53074285101)
cancelled [Chromium](https://github.com/BrendanH18/thegreatunknown/actions/runs/53074285101/job/164348819849)
and [Chrome](https://github.com/BrendanH18/thegreatunknown/actions/runs/53074285101/job/164348819868)
after 45 minutes. Both were still in `cut-thrust.spec.ts` on shard 1.
They had finished 154 and 155 of 165 cases respectively. Chromium shard 2
spent 43.2 minutes on tests alone. The final gate rejected the incomplete run.

The first split into seven groups put `control-tray` in group 1 and `cut-thrust`
second in group 2, so a worker can start it immediately. The long landing
and mission flights are in groups 5 and 6. The job limit, workers, retries
and required gate are unchanged.

On Boat, a separate Chrome failure showed the switch test reading
**Thrust** after **Throttle stays set** expired. The read took 3.2 seconds
and the hint lasts 2.5 seconds. The test now reads the reply in the same
browser call as the click. It keeps the original first-press layout check
and all four checks of the label and flight state.

## Verification

On `bx_u3t3ynvm`, Playwright reproduced the old five Chromium groups
of 165, 156, 63, 88 and 136 cases. With weights `9:4:7:6:5:6:11`
and `--list`, each browser split into 116, 53, 85, 76, 64, 78 and 136 cases.
The combined lists matched all 608 unsharded cases in 85 files per browser
exactly once, including the screen matrix.

The production bundle, three TypeScript checks, formatting and lint on the
changed code and 57 CI and control unit tests passed. All 33 targeted
browser cases passed with one worker per sandbox.

| Cases | Chromium | Chrome | WebKit |
| --- | --- | --- | --- |
| Seven switch modes | `bx_fyqpprb3` | `bx_zg9j7cb2` | `bx_u3t3ynvm` |
| Six contact, climb and touchdown checks | `bx_3mn74vhn` | `bx_nk7wqxq5` | Passed on main |

An extra spacing check on repeated presses found that **Rate stays on**
uses more of the button than the first hint. Both lines were readable in
the 320 px Chrome capture. No game code or layout changed.

## First hosted run

[Chromium group 1](https://github.com/BrendanH18/thegreatunknown/actions/runs/53088251789/job/164393572759)
finished its tests in 27.2 minutes. Two assertions failed. The Autopilot
reminder had disappeared by the phone check, and ten rapid presses lit
Thrust for 512 ms against a 500 ms limit.

Use the existing flight clock on reload to check the reminder five seconds
into the flight and its expiry by eleven seconds. Keep the real tap and
fuel check. For the synthetic burst, use Playwright's clock to check that
Thrust stays lit at 99 ms and goes out at 100 ms.

Both cases passed on Chromium on `bx_ak3f443r`, first alone and then
three times with two workers. Both passed on Chrome and WebKit on
`bx_gukspx73`. All 95 related unit tests passed.

## Second hosted run

[Chromium group 5](https://github.com/BrendanH18/thegreatunknown/actions/runs/53091825615/job/164404971911)
passed 63 cases. In the remaining case, the trace showed a correct reading
of **More ↓** at 1280×800 in Auto. The first measurement took 5.009 seconds
and missed the five-second retry deadline.

The test now waits for the first measurement within the test timeout. It
retries for up to five seconds if visibility disagrees with the scroll
position. On `bx_z363gyjj`, delaying the first reading by 5.2 seconds
reproduced the old failure and passed after the change. A cue that stayed
visible without overflow still failed.

The landing case passed in Chromium on `bx_z363gyjj` and in Chrome and
WebKit on `bx_5crfqb6a`. The flight menu and Orbit planner checks passed
in Chromium. TypeScript, ESLint and Prettier passed.

## Third hosted run

[Chrome group 7](https://github.com/BrendanH18/thegreatunknown/actions/runs/53096009823/job/164418042467)
hit the 45-minute job limit during the final lunar hover. The desktop Orbit
lesson had already failed after 4.1 minutes. Chromium passed the same 136
cases in 38.1 minutes, including 25.5 minutes of Orbit lessons and 12.2
minutes of survey saves across two workers.

The [eight groups](../../../CONTRIBUTING.md#checks-before-opening-a-pull-request)
keep groups 1–6 intact and split the last 136 cases into 43 and 93. Orbit
lessons now share a runner with four short files. Survey saves run in
group 8. The timeouts, worker counts, retries and final gate are unchanged.

On `bx_7cygq2hj`, the 24 Playwright lists matched all 608 cases once per
browser. All 13 workflow tests passed. The desktop lesson passed in Chrome
in 1.4 minutes alone and in 1.1 minutes alongside the Orbit colour checks.
On `bx_6fx76pfv`, Chrome completed the lunar hover and save in 5.5 minutes.

## Fourth hosted run

[Chrome group 3](https://github.com/BrendanH18/thegreatunknown/actions/runs/53101870310/job/164436457730)
passed 84 cases. In the tutorial, the first save returned HTTP 200. The
browser had a newer save with one survey and one sample queued when the
assertion expired about 12 seconds later. Routine uploads can wait 20
seconds after a successful upload.

The test now waits for both rewards and a cleared upload marker in the
same signed-in slot. It still requires a PUT for Earth. On `bx_8nn2ef9c`,
holding the receipt until 6.5 seconds after replay reproduced the old
five-second timeout. The updated test passed with the same delay.
The normal tutorial passed in Chrome, Chromium and WebKit. TypeScript,
lint, formatting and 48 cloud and workflow tests passed. The PostgreSQL
case runs separately in CI.

## Fifth hosted run

[Chrome group 1](https://github.com/BrendanH18/thegreatunknown/actions/runs/53105142303/job/164446684022)
still showed 18,000 kg of fuel after a real tap on Thrust. Installing
Playwright's clock for the later burst had changed the animation timestamps
for the real tap too. The [flight loop](../../../src/core/loop.ts) services
input between slow frames only when timestamps match the browser timeline.

On `bx_jrxkxmhs`, withholding animation frames for 350 ms during a tap
reproduced the full tank with the mock clock. The same tap used fuel on
the native clock. The real tap and the synthetic burst now run in separate
tests. Chrome, Chromium and WebKit passed both, including the exact 100 ms
pulse for ten simultaneous presses. Both passed three more times in
Chrome with two workers.

The 24 Playwright lists covered each of the 609 cases per browser once.
The groups now contain 117, 49, 89, 76, 64, 78, 43 and 93 cases. Four
Earth Return cases moved from group 2 to group 3. All 56 control, loop
and workflow unit tests passed, as did TypeScript, lint and formatting.

## Remaining risk

The distribution depends on file order and test counts. Check it again
when adding long suites or updating Playwright.
