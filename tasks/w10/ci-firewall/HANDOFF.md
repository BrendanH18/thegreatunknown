# C1510 · CI firewall startup

**Superseded.** C1510 stopped after three requests for changes. Use the
[C2110 handoff](../ci-excerpts/HANDOFF.md) for the current candidate.
This historical record concerns R1 at `e5118f047a45727d517fa60434a2377354629b14`.

Base A047 `5bd03795581416fc5708f4a388e53521eee1420c` includes main
`d378cd8a9f0296fbe1de39e67f9b285e39da8f2e`. For the historical change see
`git diff 5bd0379..e5118f0 -- .github/workflows/checks.yml tools/ci/firewall ops/CI-FIREWALL.md tasks/w10/ci-firewall`.
Only the startup step changes in the workflow. Checkout, credentials,
runner, toolchain pins, protected installs and subsequent gates stay intact.

The unchanged npm launcher 2.0.6 with an empty installation root and
isolated network reproduced the exact release lookup error. The warm
Boat probe returned 1.16.1. The pilot passed 21 startup and 13 browser
prerequisite controls. An earlier fixture read shell startup files and
failed. The revised harness isolates HOME and disables shell profiles.
It exercises the workflow shell lines with local stubs and records the
last attempted command, including both policy block locations.

## Historical R1 checks at e5118f0

Use the provisioned browsers and firewall. Stop on failure. Run the
deliberately offline control last. It requires Linux user and network
namespaces and an installed 2.0.6 launcher, copies only the launcher JS
and manifest to scratch and leaves the regular cache untouched.

```sh
set -e
git rev-parse HEAD
node tools/ci/firewall/check.mjs
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run test
pnpm run build
pnpm run test:e2e
sfw pnpm exec vitest run tools/ci/firewall tests/ci --reporter=verbose
node src/render/probe.mjs
node tests/host-https.ts --local
bash tools/ci/firewall/offline.sh
```

Ignored Pi evidence in `artifacts/w10/ci-firewall/` includes base
`inspection.log` and `pilot*.log`, detached `checks.log`, `controls.log`,
`render.log`, `tls.log`, `offline.log`, `main-apply.log` and captures
under `artifacts/w2/empty/` and `artifacts/w10/flight-host/tls/`.
Use the log headers for the exact tested revision.

The [incident notes](https://github.com/BrendanH18/thegreatunknown/blob/b8172eb3705d38badda78cf0a128e657458aafc9/ops/CI-FIREWALL.md) describe why the gate
still stops on service failure. No live cold download or GitHub runner
administration was attempted. A new vendor banner can fail the strict
check. The local version floor cannot attest a cached binary or expose
errors hidden by the launcher. The CI incident's underlying cause remains
unknown. No automatic recovery is claimed.
