# M7 · Observatory and flight presentation

The lead integrates the ten product streams on the M6 base in
`feat/ops/m7-release` and publishes the reviewed candidate as
`feat/ops/m7-main`. This covers ordinary flight, Earth Return and
all eight Observatory targets. Review [PLAN](../../PLAN.md),
[the interfaces](../../INTERFACES.md), [the art direction](../../docs/ART_DIRECTION.md)
and the [release record](m7-release/HANDOFF.md). Each stream records
its own first failures, commands, versions and evidence in its handoff.

## How to exercise the candidate

Use the assigned Boat and a clean detached clone of the exact SHA.
The frozen install must succeed through the firewall. If it fails,
stop and report it. Do not change the dependency set. Only one test
server may own the working directory. Start local browser programs in
an isolated loopback network. Unit and command-line checks run in the
ordinary sandbox shell. No hardware provider calls.

```bash
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
node tools/notices/verify.ts
loopback() { unshare -Urn -- sh -c 'ip link set lo up && exec "$@"' -- "$@"; }
loopback xvfb-run -a pnpm run test:e2e
loopback xvfb-run -a node src/render/probe.mjs
loopback xvfb-run -a node tests/host-https.ts --local
```

Use [the offline recipe](../../tools/bake/README.md) to reproduce all
three reference outputs. No paid work or provider access is required.

```bash
OUT=$(mktemp -d)
export OUT
loopback xvfb-run -a sfw pnpm exec playwright test -c tests/m7-flight/playwright.config.ts
loopback xvfb-run -a sfw pnpm exec playwright test -c tests/m7-owner/playwright.config.ts
loopback xvfb-run -a sfw pnpm exec playwright test -c tests/m7-deck/playwright.config.ts
loopback xvfb-run -a sfw pnpm exec playwright test -c tests/m7-pilot/playwright.config.ts
```

For the hosted run, set `M7_PREVIEW` to the supplied public HTTPS
origin from the review request. Run the following without loopback
isolation on that Boat.

```bash
xvfb-run -a node tools/check-host.ts "$M7_PREVIEW"
OUT=$(mktemp -d) M7_PREVIEW="$M7_PREVIEW" xvfb-run -a sfw pnpm exec playwright test -c tests/m7-flight/playwright.config.ts
```

Begin a normal flight, open **Flights → Observatory** and select each
view. Check the source record and explanatory text, try the alternate
modes, move and reset the view, pause and resume motion, hide the
controls and capture a PNG. Reopen during a delayed acquisition, then
return to the same flight. Keep journal, time, fuel and pending controls
under the original flight's ownership. Inspect the opening Earth, chase
view and cockpit, then try the ordinary photo mode. Check compact and
wide input, resource failure and recovery and the visibility of consent.
Review the stepped terrain regression on the landed sunset view.

The lead runs all gates on the candidate, compares the public distribution
with a separate clean build, runs the hosted tour on both profiles and
publishes stills for review. Independent reviews cover the combined
change. Approval is required before promotion. M8 retains the native
performance and owner-device work.
