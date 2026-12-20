# C2110 R2 · Firewall failure excerpts

Direct parent `e73ebfad12b9f857693ad254bc3a76a05442ec07`.
Replayed all nine paths from `d8a06e11d90bd78aa298462afe54988bc4119f7b`.
Only the excerpt logic, its tests, [operating notes](https://github.com/BrendanH18/thegreatunknown/blob/b8172eb3705d38badda78cf0a128e657458aafc9/ops/CI-FIREWALL.md)
and this handoff differ from that trial. Workflow, original supervisor
suite, offline control, process lifetime and success checks stay fixed.
No new dependency, retry or bypass.

## What changed

A real Bash step exports SHLVL. At level 1 the earlier check obscured
HTTP/1.1, 1.16.1, 20.1.0 and a one-second retry interval. Validate
that binding and four runner flags individually. A second variable with
the same value still masks it. Run real Bash files at levels 1 and 2
with synthetic push, pull request and Boat environments on both streams.

An unlabelled 48-character value exposed its wrapped suffix YWJjZA.
Stop the excerpt on an ambiguous opaque run, including wrapped material
with slashes. Preserve independent reasons after ordinary addresses.
Check split labels, quoted text, false token prefixes and complete-field
clipping. The older `44b9bb2` withheld the suffix but lost path errors.
Identical 155-case excerpt tests failed 95 times on that export and
41 on `d8a06e1`. The revised pilot passed all 213 original and 44 new
controls. Historical C1510 attempts and the first C2110 remain separate.

## Detached checks on Boat

```sh
set -eo pipefail
git rev-parse HEAD
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run test
pnpm run build
pnpm run test:e2e
C1510_REAL_TIME=1 sfw pnpm exec vitest run tools/ci/firewall tests/ci --reporter=verbose
sfw pnpm exec playwright test tests/e2e/transfers.spec.ts --repeat-each=3
node src/render/probe.mjs
node tests/host-https.ts --local
bash tools/ci/firewall/offline.sh
```

In the lead checkout use `artifacts/w10/ci-excerpts-r2/`. Compare the
SHA-first review-old, review-r3 and review-head logs. In c2110-scripts
pass the absolute check.mjs path to Bash realbash2.sh and Node holdout.mjs.
Pass the checkout path to the scripts-redact variants, scripts-wf.sh and
scripts-procs.sh. Use only synthetic inputs. Inspect outputs and codes,
since a script can report failures and exit zero. The negative exports
contain only the new test overlay. See comparison.log for byte checks,
main-apply.log for isolated application to main and controls.log for the
real deadlines. Keep all transfer failures separate from firewall trials.

No live Actions trial or cold acquisition. The offline namespace
reproduces a possible failure, without identifying the historical cause.
A separate session escapes group cleanup. Ambiguous input may lose
detail and unknown or transformed secrets can escape filtering.
Never supply credentials. Keep this evidence private.
