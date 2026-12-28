# G15 · Recover tagged shared locations

> **Later changes**
> The lead repeated the [explicit choice](webkit-tagged.png) and
> [Moon approach](webkit-untagged.png) in Linux WebKit on `700093bc`.
> The separate clean-link retry now allows 256 characters of known tags
> in addition to the 256-character limit on the actual location.
> The whole tagged address remains invalid for direct flight.

On the original build, Linux WebKit showed **Location unavailable** and
an Earth preview for `/play?seed=42&body=moon&lat=0&lon=0&fbclid=example`.
All three new positive parser cases failed before the change.

Added only `fbclid` and `gclid` to the existing campaign tag list for
**Open clean link**. The pilot still chooses whether to follow the link.
The original query must fit the 256-character limit and have unique keys.
After removing known tags, the entire remaining query must pass the
existing location parser. Unknown fields, tokens, mixed destinations
and incomplete sites still prevent recovery. The clean link carries
only the destination and goes through normal orbit and terrain checks.

## Verification

Boat `bx_ce6tnfry` used `920b1301` plus the scoped changes. All 14 tests
in `src/core/spot.test.ts`, `src/core/flightStart.test.ts` and
`tests/shared-spot.test.ts` passed. TypeScript, scoped ESLint and
Prettier and the production bundle passed.

All 30 cases in `tests/e2e/spot-links.spec.ts` passed across Chromium,
Chrome and Linux WebKit. Following the clean link opened a Moon approach
with `fbclid`, a Saturn orbit with `gclid` and the Sun Observatory with
both UTM and `fbclid` tags. Each destination URL excluded all tags and
fragments. The Chromium pilot's Moon journey left IndexedDB and the
cloud record unchanged with no API writes. Guests could still load their
Sandbox flight and return to their surveyed Earth.

The first run's ignored working files were local to that checkout.
The retained pair above shows the prompt and resulting 25 m hover
on a 390 × 844 viewport. The Boat was deleted.

## Integration

The lead should include the two click IDs in the campaign tag list under
**Shared locations and public discovery** in `INTERFACES.md`. Longer
queries still fall back to a preview without a clean link. The test
pilot uses a local identity and isolated storage. Live ad redirects,
production accounts and native Apple devices were outside this check.
