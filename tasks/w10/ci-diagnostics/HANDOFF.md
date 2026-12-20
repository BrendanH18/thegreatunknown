# C1510 R3 · Firewall diagnostics under Actions

**Superseded.** Use the [C2110 handoff](../ci-excerpts/HANDOFF.md).
The third review requested changes at `44b9bb291853ebc09b9587490e0dabd473c00add`.
Runner defaults and long paths still consumed later HTTP and permission
errors. The record below describes the historical R3 trial only.

Parent `e73ebfad12b9f857693ad254bc3a76a05442ec07`. Only the seven paths
from `a4f2cb8456c5fba50381ba5319b7411e2d390ac0` were replayed. The
workflow matches R1 and R2. The runner, permissions, version floor,
bootstrap, package policy and later steps are unchanged.

R1 discarded unfamiliar output and let a descendant hold an output pipe
for 80 s. The revised Node check bounds both streams until close, preserves
sanitized failure details, and kills only its own Linux process group.
An orphan with closed descriptors also fails. No timeout binary, retry,
cache change, alternate download or extra release request is required.

The reviewer's five examples reproduced on R2. Public values such as
`verify`, `Linux`, `403` and the API origin masked useful text. R3
recognizes specific public metadata pairs and marks overlapping
environment matches before removing URL words. A separate secret with
the same value still takes precedence. The tests compare both streams
with and without Actions metadata. They require identical HTTP, TLS and
platform reasons, one failing probe, no subsequent commands and no
changes to the simulated Actions command files. Successful tool setup
must append exactly one directory to the path file.

## Historical R3 checks at 44b9bb2

Use provisioned browsers. Stop on a real firewall failure. The last
command deliberately exercises an isolated, offline copy of the same
launcher with no cached executable and no package operations.

```sh
set -eo pipefail
git rev-parse HEAD
node tools/ci/firewall/check.mjs
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run test
pnpm run build
pnpm run test:e2e
C1510_REAL_TIME=1 sfw pnpm exec vitest run tools/ci/firewall tests/ci --reporter=verbose
node src/render/probe.mjs
node tests/host-https.ts --local
bash tools/ci/firewall/offline.sh
```

The harness runs extracted workflow lines in Bash with errexit and
pipefail against isolated stubs. The normal suite scales only the clock
in a scratch copy for three cases. The explicit run uses unchanged bytes
for the 75 s sleeper, resistant leader and 80 s pipe holder. Check each
deadline around 60 s, early signals, direct exit 124, no surviving live
fixture PID and no later package command. Synthetic cases include
overlap across URL boundaries, wrapped values, split UTF-8 writes,
credential collisions, command injection, floods and zero-exit errors.

Pi evidence in `artifacts/w10/ci-reasons/` includes the reviewer's
unchanged synthetic controls in `reviewer-before.log`, `reviewer-after.log`
and `reviewer-controls.log`. Compare the five pairs of stderr lines and
their exit codes. The scratch pilots used an R2 archive with the indicated
checker and test hashes. Use the SHA-first `checks.log`, `controls.log`,
`render.log`, `tls.log`, `main-apply.log`, `offline.log` and captures for
the submitted revision. The application check applies the complete patch
to the approved parent in a separate index and compares tree IDs before
running the focused suite on that export. Earlier evidence remains in
`artifacts/w10/ci-diagnostics/` and `artifacts/w10/ci-firewall/`.

See [incident and limits](https://github.com/BrendanH18/thegreatunknown/blob/b8172eb3705d38badda78cf0a128e657458aafc9/ops/CI-FIREWALL.md). Redaction is
conservative and cannot recognize every encoding. The probe cannot
recover information hidden by the launcher or identify the historic
outage. No live cold install, administration or deployment was attempted.
