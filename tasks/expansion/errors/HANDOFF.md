# Error reports and public privacy notice

The game and server can run without a reporting project. A valid public
`SENTRY_DSN` activates errors only. Operational details are in
[Player accounts](../../../ops/PLAYER-ACCOUNTS.md#optional-crash-reporting).
[CR-1](privacy/HANDOFF.md) covers the public notice and provider sources.

## Evidence

On Boat `bx_6bgamkwe` the lead ran 2,558 tests with PostgreSQL 16, both
flight sweeps and the Earth detail table. The focused host, reporting
and cloud suite passed 67 cases. Test events contained synthetic names,
account headers, save content, URLs and messages. Browser tests inspected
outbound envelopes before any network delivery. Node tests intercepted
the fatal startup report in a child process and required a nonzero exit.

On `886ed9ff`, initial downloads in Chromium, Chrome, WebKit, Firefox
and Edge stayed under 3.63 MB with reporting disabled and 3.66 MB with
a synthetic project and account configuration. The allowance is 15 MB.
The reporter itself used 29,519 compressed bytes and made no idle calls.
The standard release test counts bytes at the server and checks browser
and worker timing. For configured HTML the lead counted the dynamically
injected document and matched game requests against their timing entries.
An early Firefox measurement stopped while querying workers after a
temporary worker had been closed. The rerun sampled game workers
before the shared-memory test.

Railway Dev `7ab8f0e9` passed the private storage check, guest lesson
and replay, public headers, shared worker memory and installation checks.
Native clipboard, a generated landing, restoring the parked flight and
the phone Observatory also passed. A browser-only override let the
lead check Clerk with strict embedding in Dev. The real library loaded
with an expired local pilot selection and made no calls to the save API.
The authenticated save journey uses a locally signed identity.

CR-R2 approved `9e53b0ee` after the startup label and network disclosure
changes. The lead reran all 2,558 tests, and 24 browser checks passed
across Chromium, Chrome and WebKit. The HTTPS and both five-browser
cold checks passed. The new compressed reporter is 29,558 bytes. The
largest configured transfer was 3,659,131 bytes. All five sessions
sent zero reports during launch. On Dev `48210c17` the private save
check passed. Both the guest tutorial and device checks retained worker
isolation. A separate Clerk library check repeated both embedding
policies without any sign-in or save API call.

## Review follow-up

On Boat `bx_srt6adfx` the lead reproduced both bugs on `dc18ac06`.
A full timing buffer hid the late mission module's code location.
A pilot disconnect hid a later storage failure. CR-R3 approved
`0791d3f7`. All 68 focused tests and all 2,559 suite tests passed.
The lead also interrupted six uploads, checked a failed save after
the upload had finished and tested the documented production-only
installation with the shared reporting module included.

The local HTTPS receiver saw no follow-up to its redirect. A stalled
request ended after two seconds. Leaving a response body open did
not delay completion. The corrected browser tests passed in Chromium
and Chrome. WebKit crashed while creating a browser context before
the signed-in case. Two isolated runs of all eight WebKit cases passed.
The original log and trace are under `artifacts/checks/sentry-r3-*`.

Five cold launches passed with reporting disabled. The configured
probe checked the dynamic page's byte count against Content-Length.
Playwright routing hid Firefox's decoder transfer sizes, so the lead
blocked the synthetic receiver inside Firefox and repeated that
measurement without request routing. The largest configured transfer
was below 3.7 MB, including 29,715 compressed bytes for the reporter.
No launch sent an error report.

## Limits

No production error was deliberately sent. The receiver and quota in
the owner's Sentry dashboard are outside the browser tests. Some
unverified code frames will be dropped, including scripts the browser
never exposed to the observer. Network providers still
see connection metadata. The notice links to their policies and to the
owner's chosen support address. Review the notice after provider plan,
retention or backup changes.

Local evidence lives under `artifacts/checks/sentry-*` and
`artifacts/expansion/errors/`.
