# M0 follow-up

Five W10 paths from 3025578 apply to the unmodified M0 host. The actual
release assets and app are unchanged. The workflow checks for a healthy
canvas and calls the same rendered-pixel and recovery checks used in
the original review. The TLS probe runs the production handler on
loopback without a public port or privileged service in CI.

See artifacts/ops/ci-graphics/checks.log, docs/evidence/m0 and the CI
links in PROGRESS.md or the review dispatch. The release test does not
measure the final flight, real GPUs or native Safari. Playwright's
browser binaries and OS library downloads are outside Socket Firewall
Free package coverage.
