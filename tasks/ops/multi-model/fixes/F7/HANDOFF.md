# F7 · Links with tags from posts

Startup strips recognised tags before the unchanged `parseSpot` and replaces
the current address, preserving the fragment. Both preview notices offer
**Open clean link** for unfamiliar extras.

Outside the card, tests only. `src/core/spot.test.ts` and `tests/e2e/spot-links.spec.ts`
cover both paths. Three fixtures retain rejected previews with an unknown key
in `tests/e2e/{m4-flight,menu-refresh,mode-start}.spec.ts`.

## Added names and sources

- [Instagram sharing](https://github.com/AdguardTeam/AdguardFilters/issues/244642) · `igsh`, `igsi`
- [Product Hunt](https://www.producthunt.com/p/nexupira/product-hunt-s-visit-website-link-hides-where-your-sign-ups-came-from) · `ref`
- [TikTok](https://ads.tiktok.com/resources/help/article/tiktok-click-id?lang=en) · `ttclid`
- [LinkedIn](https://www.linkedin.com/help/lms/answer/a5943138) · `li_fat_id`
- [Reddit](https://ads-api.reddit.com/docs/v4/guides/programs/capi/click-id-persistence) · `rdt_cid`
- [HubSpot newsletters](https://community.hubspot.com/t/how-do-i-remove-hubspot-free-links-from-url-in-email/117293) · `_hsenc`, `_hsmi`
- [Google campaign URLs](https://support.google.com/analytics/answer/10917952?hl=en) · `utm_id`, `utm_source_platform`, `utm_creative_format`, `utm_marketing_tactic`

## Boat bx_8hc23uvu

Beforehand, Chromium retained Moon tags and omitted unknown-key retry.
Both regressions failed, as did 35/39 revised unit cases including the
return type change.

The bundle, type checks, changed-file ESLint and Prettier and 176 unit tests
passed. Playwright passed 25 Chromium and 24 WebKit cases. WebKit skips the
Chromium-only two-device cloud fixture.

All 105 supplementary Chromium cases passed. O16 at 390 × 844 touch and
1440 × 900 covered 70 visits and 70 script-free previews. All 36 tagged
destinations opened directly. Reload, Back and Forward kept the clean URL.
Tags before, between and after fields worked together. Duplicate and oversized
fields stayed blocked. Test values stayed out of game text, history state,
storage and subrequests. Inspected six JPEGs, including 844 × 390.

**Fly here?** preceded control of the Moon and Saturn with an occupied Sandbox.
The archive stayed unchanged. Observatory still opens above Earth and reviews
an occupied Earth slot on exit. Plain and tagged Moon links both showed
“Impact risk · Thrust off” behind [the prompt](saved-phone.jpg). It cleared on
acceptance at 25.0 m. Left unchanged. No physical devices or live accounts.

## Proposed text

README.md · End of “Share a location”

> The game removes recognised tags automatically. For unfamiliar tags, choose **Open clean link**.

INTERFACES.md · Replace “Known campaign tags”

> Require unique keys. Only exact campaign names in `src/core/spot.ts` qualify for automatic removal. Unfamiliar extras require **Open clean link**. Preserve game options. Limit queries to 512 characters, discarded fields to 256 serialized characters and original location fields to 256 characters including `?`. Keep parser, world, terrain and saved-flight checks.
