# F7 review · Links with tags from posts

**Approve with small corrections.** Reviewed `600b86cb` against `9280d61d` in
bx_g8pafa5j. No fault puts a save at risk.

## Correction

**`src/core/spot.ts:85`: beehiiv's `_bhlid` is missing.** The card asks for tags
that major newsletters add. beehiiv reportedly puts `_bhlid` on its outgoing
links ([Brave](https://github.com/brave/brave-browser/issues/40716),
[ClearURLs](https://github.com/ClearURLs/Addon/issues/507)). A Moon link with
beehiiv's three `utm_` tags and a made-up 40-character `_bhlid` gets **Open
clean link** instead of the Moon. Add `'_bhlid'` there and to the list in
`spot.test.ts`.

## Checked

- **Saves:** guest and faked pilot, with no save, Earth, Sandbox and an
  interrupted flight, on Moon, Saturn and Observatory links. Tagged and
  `#fresh-orbit` links gave the clean link's address and prompt. Stored flights
  and cloud writes were unchanged through reload, Back and Forward. Two tabs
  and six reloads during loading also passed (guest).
- **Game options:** my own grep found none missing from the list. 400,000 random
  queries, with mixed order and encoding, never dropped an option, duplicate or
  changed place.
- **Tag values:** absent from the page, storage, history, console, later
  requests and two captured Sentry reports. Referrers carried only the origin.
- **Offline:** there is no service worker, so nothing differs.
- **Tests:** without the fix, 35 of 39 unit tests and both browser tests tried
  fail. With it, the location suite passes in Chromium, as do the changed
  menu, restart and Earth Return tests. Three tagged-link tests pass in WebKit.

## Tag names

`ref` is safe. The game never reads it, and a mistyped `lon` or `body` still
fails. Matching is exact, so `Ref` needs a click. Instagram's source shows
`igsh` and `igsi` on its own share links, not on links out to other sites.
Product Hunt's and HubSpot's pages refused my requests (403), so I couldn't
confirm those two sources.

## For the lead, not faults in this fix

- Known tags over 256 characters still end at "Location unavailable" with no
  **Open clean link**. A 156-character `fbclid`, the length in published
  examples, plus four ordinary `utm_` tags did it. The card keeps the limits,
  so changing this is your decision.
- `INTERFACES.md:1837` is wrong until the handoff's text is merged.
