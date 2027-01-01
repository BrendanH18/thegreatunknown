# F1 · Try a Moon landing

“Step onto the Moon” now comes first. Its text link opens the existing
Sandbox approach. The picture and homepage script are unchanged.
**Fly from Earth** sits beside **Field log** after touchdown.

The crash card recommends only the current flight’s checkpoint, recovery
copy or save. **Try again** comes first in gold only after confirming an
empty slot and no matching recovery copy. Other flights remain selectable.

## Verification

Four Chromium regressions failed on the original build. The planner came
first and crashes highlighted another flight’s survey, recovery copy or
checkpoint.

Boat `bx_nnf2resg` passed type checks, ESLint, Prettier, the production
bundle and 288 tests in 11 Vitest files. Vite warned about large chunks.

After an interruption I reran the remaining WebKit cases and fixed one
Chromium test to find **Review saved flight** as a link. Loading after a
crash restored Mars as the target. Across runs, 110 end-to-end and 22
landing panel checks passed. WebKit skips two Chromium network fault tests.

The homepage link measured 44 px high at [1440 × 900](home-1440.jpg),
[390 × 844](home-390.jpg) and 844 × 390. With [only an Earth save](retry-390.jpg)
I crashed, retried and landed. The Earth survey stayed intact. Without
one, Earth offered **Start lesson**. The [landed controls](landed-844.jpg)
fit without scrolling. The link stays hidden during flight, on Mars,
in both Exploration starts and in fixtures without a journal.

Chromium’s isolated account fixture opened the hover directly with a
cloud-only Sandbox save. Landing showed “Two saves · Choose which to keep”
in Flights and preserved the cloud original. A local Sandbox save triggered
[Fly here?](review-390.jpg) and gold [Load save](load-390.jpg) after a crash.

Outside the card I changed only
`tests/e2e/{notices,flight-menu,landing-flight}.spec.ts` and
`tests/practiceApproach.test.ts`. No wiring changes. I did not test live
accounts, native devices or play with human pilots.

## Proposed text for PROGRESS.md

> The homepage opens a Moon landing 25 m above a sunlit site. Sandbox
> saves separately. After a crash the gold action stays with that flight.
> On landing, Fly from Earth offers a new guest the lesson or lets a
> returning pilot review their Earth save.

AGENTS.md and DECISIONS.md already cover the briefing exception.
