# D01 · A Moon landing one press away

**Do it, homepage first.** The game already accepts the link. The crash card
and the way back to Earth need work. Based on the captures and the
source. Nothing was run.

The link, in both places, is `/play?seed=1&body=moon&lat=15&lon=112`.
O3 landed at this site (`O3/37-landed.jpg`), and the landing tests use it.
It opens a fresh Sandbox flight, hovering 25 m up, without briefing or sign-in.

## 1. What the player sees

**Homepage.** "Step onto the Moon" becomes the first feature, so "Explore the
game ↓" leads to it. Under its paragraph, on desktop and phone, is a 44 px
text link with a note:

> **Try a Moon landing**
> Start 25 m up, no account needed. Saves as your Sandbox flight.

**Who sees what after pressing it**

| Player | Sees |
| --- | --- |
| New guest | The hover: "To land · choose Settle −0.5 below" |
| Guest with an unfinished Earth or Great Unknown flight | The same. That flight isn't touched |
| Anyone with a Sandbox flight on this device | The existing "Fly here?" card, with their save described, **Review saved flight** and **Fly here**. Two presses |
| Signed-in pilot | The same rules. The landing syncs as their Sandbox flight |

**Crash.** "Flight ended". **Try again** is gold unless there is a Sandbox save
or an interrupted flight to recover. Today a guest with an Earth flight gets a
gold **Load save** that leaves the Moon (`O3/35-crash.jpg`).

**Landed.** **Step outside** stays the main button, then the walk and sample
as now. In Sandbox on the Moon, the panel gains one line beside **Field log**:

> **Fly from Earth**

It opens `/play?intro=1`, the homepage's Earth link:

- No Earth flight: Earth orbit and the existing offer, **Start lesson**.
- Otherwise: the existing **Continue Exploration · Earth** or **Start over…**.

**End of the lesson** (second step). After "Lesson complete", a quiet link:

> **Try a Moon landing** · Your Earth flight is saved separately.

On a phone the row already holds three buttons (`O3/21-complete.jpg`), so it
takes its own line below them.

## 2. The smallest version

1. The homepage link and note, with that feature moved first.
2. **Try again** in gold after a practice crash.
3. **Fly from Earth** on the landed panel.

Add the lesson link once D02 and D03 have settled that card. All three plans
want space on it.

Leave out: a new save slot, a landing tutorial, scoring and links to other places.

## 3. Where it goes

- `public/about.html`, `public/home.css`: the link. `.feature p:last-child`
  styles the paragraph, so that selector must change. Give the section
  `id="moon-landing"`. `home-session.js` stays as it is.
- `src/ui/flightMenu.ts`, `createFlightEnd` → `describe()`: prefer `retry` when
  `retryNote` is set and `saves` has no entry for the current mode. Leave
  `rewind` and `recover` ahead of it.
- `src/ui/landing.ts`: the line, shown for `phase === 'supported'`, body `moon`
  and journal mode `sandbox`. The `session` passed to `update` needs `journal` too.
- `src/ui/lesson.ts`, `src/ui/hud.css`: the later link, outside `.brief`. A real link, not a `new` action, gets the "Fly here?" check for free.
  Leaving the page already queues a save of the Earth flight.

No save format, shared type or cloud change. Old saves stay valid.

## 4. What could go wrong

- **Continue playing then opens the Moon (biggest risk).** Ordinary entry follows
  the newest save. A guest with an Earth flight who tries the landing returns
  to Sandbox tomorrow. Their Earth flight is safe but can look lost. AGENTS.md
  asks for this ("Resume the latest flight on ordinary entry"), so keep the rule.
  **Fly from Earth** and D10's line by **Continue playing** are the remedy.
- **It skips the briefing.** AGENTS.md says "First-time guests go straight to the
  flight briefing from the homepage or plain `/play`". The owner must accept an
  exception: "The homepage's Moon landing link opens the landing directly. Offer
  the lesson when that guest first reaches Earth."
- **The picture rule holds.** AGENTS.md says "Keep homepage screenshots inline
  without links to image files." A text link to the game is allowed. Keep the
  picture unlinked too, so that a stray tap doesn't start a flight.
- **Social posts.** P14 would post the `/play` link itself. Added tags such as
  `fbclid` make it open an Earth preview, "Extra tags on this link". Post
  `https://thegreatunknown.space/#moon-landing` instead.
- **One Sandbox slot.** After "Fly here", the first change makes the old flight
  the local backup, which may displace an older one. The card says so.
- **A Sandbox save only in the cloud** gets no "Fly here?" card. The existing
  conflict choice should catch it. Test this.
- **Physics** is unchanged. "Practice may set an initial position only in a fresh
  Sandbox" (DECISIONS.md) still holds.

## 5. How to know that it worked

**Tests**

- `notices.spec.ts`: the link and its address, no picture inside a link, and
  no flight code loaded by the homepage.
- `spot-links.spec.ts`: from the homepage, one press reaches the Moon panel for a
  new guest and for one with an Earth save, whose slot is identical after a
  landing. With a Sandbox save, "Fly here?" comes first.
- `landing-flight.spec.ts`: after a practice crash with only an Earth save,
  **Try again** is gold. `flight-recovery.spec.ts` expects a gold **Load save**
  when a Sandbox save exists, and must still pass.
- **Fly from Earth** with and without an Earth flight.
- A pilot whose Sandbox save is only in the cloud.
- A unit test: both links parse, and the site is clear and sunlit.

**Watch five people**, two on phones. Do they find the link, choose Settle
(O3 chose Cut) and step outside? What do they press next? Can they get back to
an Earth flight? Time the press to the hover on a real phone. O3's
two to three seconds began inside the game.

## 6. Whether to do it

Yes. O3 went from hover through a crash to a sample and back aboard in under
three minutes, and most of the parts exist. It won't teach orbits, and on an
upright phone the panel still covers much of the ground (D12). Don't ship the
homepage link without the way back to Earth.

**Effort:** small, and small again for the lesson link.
