# O16 · Arriving from a post

31 December 2026 · Chromium on localhost, fresh guest per visit, 390 × 844 touch. All 18 tagged locations behaved identically at 1440 × 900 (11–12).

| Address | None | fbclid | UTM pair | igsh | ref | gclid | Both |
|---|---|---|---|---|---|---|---|
| `/` | Home | Home | Home | Home | Home | Home | Home |
| `/play` | Brief | Brief | Brief | Brief | Brief | Brief | Brief |
| Moon | Direct | Retry | Retry | Edit | Edit | Retry | Retry |
| Saturn | Direct | Retry | Retry | Edit | Edit | Retry | Retry |
| Black hole | Direct | Retry | Retry | Edit | Edit | Retry | Retry |

Queries used `fbclid=IwAR0abc123`, `utm_source=reddit&utm_medium=social`, `igsh=abc123`, `ref=producthunt`, `gclid=abc`. Both used `fbclid=IwAR0abc123&utm_source=reddit`.

**Home** showed Earth and kept the URL until “Play now” opened **Brief** at `/play?intro=1` (`public/about.html:68`). **Brief** showed “Your first orbit”, “Start tutorial” and “Fly on my own”. Direct `/play` kept its query. No warnings (01–02).

Shared links showed “Loading The Great Unknown…” then “Checking shared location…”. **Direct** reached the promised place without intervention or URL changes (README.md:138).

- `/play?seed=1&body=moon&lat=15&lon=112` — “Impact risk · Thrust off” flashed before a stable 25.0 m hover. “Land to autosave”, “To land · choose Settle −0.5 below” (03).
- `/play?seed=1&body=saturn` — rings in view, “Sandbox · Choose a survey target” (08).
- `/play?observatory=hole` — “Opening Observatory…”, “Black hole”, “Acquiring view…”, then the glowing disc (10).

**Retry** and **Edit** opened 400 km above Earth with the full tagged URL and “Previewing Earth. Your saves are unchanged.” Warnings appeared after 1.8–5.0 seconds on Boat’s software renderer.

- **Retry** showed “Extra tags on this link”. Choosing “Open clean link” over “Dismiss” reloaded the destination and clean URL (04–05, 07–08).
- **Edit** showed “Location unavailable”. Only “Dismiss” appeared. It left the tagged URL and showed “Welcome to orbit” with “Scan Earth and try a short burn, or fly on your own.” Manually removing the tag restored the destination and clean URL (06, 09–10).

**Rule that needs explaining.** “Location unavailable” conceals a working destination. `src/main.ts:99–130` distinguishes locations from ordinary entry. `src/core/spot.ts:27–54` rejects extra keys. Lines 56–93 check whether stripping recognised tags leaves a valid location (`INTERFACES.md:1837–1846`). `src/ui/locationNotice.ts:12–35` chooses the prompt. The list omits `igsh` and `ref`.

Recognised tags are `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `fbclid`, `gclid`, `msclkid`, `igshid`, `twclid`, `gbraid`, `wbraid`, `_gl`, `mc_cid`, `mc_eid` and `mibextid`.

**Static previews.** All 35 script-free responses (HTTP 200), including Moon and Saturn, matched the homepage on Open Graph and Twitter. “The Great Unknown” — “Fly to the Moon, land by hand and step outside. Dock at a station or jump to another star in this spaceflight game for your browser.” Both use `https://thegreatunknown.space/home-earth.jpg` (2080 × 1300), “Three engines fire above the night side of Earth.” Twitter requests `summary_large_image`. Open Graph points to `https://thegreatunknown.space/`.
