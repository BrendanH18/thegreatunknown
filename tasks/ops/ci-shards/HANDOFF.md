# Browser checks on main · 31 December 2026

[Checks on `2bb254b2`](https://github.com/BrendanH18/thegreatunknown/actions/runs/53074285101)
cancelled [Chromium](https://github.com/BrendanH18/thegreatunknown/actions/runs/53074285101/job/164348819849)
and [Chrome](https://github.com/BrendanH18/thegreatunknown/actions/runs/53074285101/job/164348819868)
after 45 minutes. Both were still in `cut-thrust.spec.ts` on shard 1.
They had finished 154 and 155 of 165 cases respectively. Chromium shard 2
spent 43.2 minutes on tests alone. The final gate rejected the incomplete run.

Seven groups per browser put `control-tray` in group 1 and `cut-thrust`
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
of 165, 156, 63, 88 and 136 cases. With the [new weights](../../../CONTRIBUTING.md#checks-before-opening-a-pull-request)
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

The distribution depends on file order and test counts. Check it again
when adding long suites or updating Playwright. Only a hosted run can
confirm the time on GitHub's runners.
