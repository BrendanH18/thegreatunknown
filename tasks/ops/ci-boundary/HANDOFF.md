# I181 · Checked private CI on the revised community files

Parent 6740bf434db4b7e42c72b0fd3b9bbe56d1c66492 contains A084 R2 on the
approved A086 event selection. I172 remains on the earlier owner
proposal. This comparison requires independent review of both the new
parent and the complete assembled change.

The workflow keeps the name and events from ca3246a0. Only pushes to
main trigger the push path. Pull requests and manual dispatch remain.
Permissions, concurrency and every job byte come from C2110 R2
204fd36b8509f1807afb98a1723a64759c80832b. Its other eight files and the
three C2210 files at e43eab754e931222f66d4bac0d6760844f3e394c retain
their original modes and bytes. The launch check and the burn evidence
are independent changes. The verifier reads the whole Git tree, checks
the joined workflow in memory and identifies all remaining paths.
Review its own source and this note directly.

## Reproduce on Boat

Use a clean detached full checkout of `33bac4b` with the private input
objects. Later revisions omit `verify.py`. Use
an isolated loopback for local servers. Record every exit separately.
A failure of the firewall launcher or screening stops the install.

```sh
git rev-parse HEAD
git diff --check 6740bf43 HEAD
python3 -IB tasks/ops/ci-boundary/verify.py
node tools/ci/firewall/check.mjs
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run test
pnpm run build
pnpm run test:e2e
pnpm run typecheck
unshare --map-current-user --net env C1510_REAL_TIME=1 sfw pnpm exec vitest run tools/ci/firewall tests/ci
sfw pnpm exec playwright test tests/e2e/transfers.spec.ts --repeat-each=3 --trace on
bash tools/ci/firewall/offline.sh
node src/render/probe.mjs
node tests/host-https.ts --local
node tools/host-build.ts "$(mktemp -d)/trial"
git status --short
```

Keep the first failure, firewalled install and command logs. In private
clones check that a change to the event selector, runner, permission,
process check, wrapper, observer, mode or file set fails verification.
Preserve the actual builds and inventories. In fresh output directories
set just Vite's `__BUILD_SHA__` define to the other revision in turn.
Compare every byte of the opposite build and release manifest. Require
the host builder to refuse an extra file. Retain browser traces and read
the original armed and cancelled frames, even when a still is too late.

## Limits

The first preflight only observes the launcher output on this machine.
See [the diagnostic notes](https://github.com/BrendanH18/thegreatunknown/blob/b8172eb3705d38badda78cf0a128e657458aafc9/ops/CI-FIREWALL.md) for the package
and subprocess limits. Debug variables can still mask version numbers.
Short wrapped fragments can evade heuristic redaction. Keep the step
free of credentials. A working cache cannot establish the state of a
fresh CI worker. This check does not resolve the external failure of
main job 152226924141.

A recorded burn indication establishes occurrence. The observer has
no minimum readable duration. At 350 CSS pixels WebKit may hide fuel,
and attitude corrections can spend some propellant. Record missing
readings explicitly. This assembly makes no runtime, hosting, repository
visibility or disclosure changes.

See the matching SHA under `artifacts/ops/ci-boundary/` in the lead
checkout. Evidence from a scratch variant belongs with that variant.
