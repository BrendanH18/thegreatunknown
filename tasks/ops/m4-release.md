# M4 · Earth Return

**Owner** Lead integration. **Base** main 33bac4b672471f18b6b04cfd3f64b5ff38821f76.
Use the production build on bx_myeykjbm, bx_mpxzr7yd
and the public stage bx_5fh776fr. Keep the orbital fallback separate.

Integrate the ten assignments in tasks/w1 through tasks/w10. The player
must be able to cancel preparation in the original orbit, retain the fuel
already spent, commit a real transfer, descend through atmosphere and
land using the terrain drawn under the gear. Require stable supported
contact, a voluntary powered launch and continuous flight into ascent.
Never silently refill, teleport or advance the ship during Sunset.
Surface collisions in ordinary unassisted orbital flight remain terminal.

Use the [flight guide](../../README.md#return-to-earth) and
[visual direction](../../docs/ART_DIRECTION.md). Check representative
desktop, phone and touch paths, working controls and audio lifetime,
the pilot view, ground and sky lighting and recovery after restart.
Verify the original orbit, save and chart paths. Inspect representative
UI and workload costs. Retain failures and report hardware gaps.

Run on Boat from the exact release commit.

```sh
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run test
pnpm run build
pnpm run test:e2e
pnpm run typecheck
node tests/host-https.ts --local
node tools/notices/verify.ts
OUT="$HOME/m4-map-checks" node tests/m4-return/maps.mjs
node tools/check-host.ts https://box-node-ddfc86e7aee22940-4173.on.boat.dev/
M4_PREVIEW=https://box-node-ddfc86e7aee22940-4173.on.boat.dev/ sfw pnpm exec playwright test -c tests/m4-flight/playwright.config.ts
```

Individual handoffs document focused runs on the original workstream
revisions. The integration owner supplies whole-game results. Require
independent Claude Opus 5.5 High review of this candidate for main, including
the complete architecture, gameplay, visual transitions, transfer and
failure paths. Record findings in reviews and publish only a reviewed tree.
