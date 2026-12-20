# Long flights and Railway isolation

Start from `229ea1f6`. Reproduce the ordinary Sol flight in Chrome and
inspect the live Railway responses. Reduce the memory held during long
orbits and the work done on repeat visits. Preserve the original stars,
navigation authority, revalidation, flight controls and renderer budgets.
Use the existing 90-second control warmup and ten-minute endurance test
without changing collection, samples or either limit. Keep diagnostic
measurements separate from scored runs.

Serve the preview policy on Railway. Verify the HTTPS document, self-test,
module workers, response validators and real shared memory round trip.
Leave the domain, storage, saves and owner-only device runs alone.

| Owner | Boat | Work |
| --- | --- | --- |
| Lead | bx_3jk328ce | Original, repeat-catalogue and first integrated Chrome controls |
| Lead | bx_kpvek2q3 | Independent heap snapshots, regression tests and extended flight |
| Lead | bx_3gbnrggz | Hosting checks, exploratory cache retirement flight and independent repeat |
| Lead | bx_guwhduxc | Automated checks, release host and Railway smoke test |
| Lead | bx_dqgeku5u | Telescope expiry, recovery, and prolonged real-time flight |
| Lead | bx_st7bq239 | Paused map replacement, camera, capture, cancellation and a clean control |
| Opus 5.5 High | bx_2cjzjmfw | Independent read-only review of cache ownership, recovery, test validity and Railway deployment |
| Opus 5.5 High | bx_34dnkq9f | Independent recheck of the integrated fixes, Earth handover, closed dialogs and final measurements |
| Opus 5.5 High | bx_fn3c5td7 | Independent review of the rear-view assertion, long-flight repeats and release record |
| Opus 5.5 High | bx_mxkej2j4 | Review of worker caching after the public 304 failure |
| Opus 5.5 High | bx_p92hwnms | Recheck of the worker response matcher and the missing-worker probe |
| Opus 5.5 High | bx_7sgseuxc | Review of idle catalogue retirement, navigation authority and long-flight results |
| Opus 5.5 High | bx_x9fqxkcw | Focused review of the catalogue lifetime regression test |

Keep raw receipts in `artifacts/stability/`, the summary and repeatable
steps in [the handoff](stability/HANDOFF.md) and verdicts under `reviews/`.
