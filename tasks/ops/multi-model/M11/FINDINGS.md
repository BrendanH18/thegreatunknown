# M11 · Earth Return, Observatory, links, Atlas, journal and page lifecycle

Reviewed `891ea1cc` in Boat sandbox `bx_4j4k5fdg` with fresh synthetic
profiles. Chromium with software rendering, except where stated.

Two confirmed findings. Both come from fixed deadlines on downloads that are
still progressing. Everything else in scope did what it said, within the
coverage below.

Slow connections were simulated with a small proxy in front of the preview
build. It shares one downlink across all requests, compresses scripts as the
production host does and adds 100–400 ms of latency.

## Confirmed

### 1. Broken · On a slow connection Earth Return can never be prepared, and Try again never helps

**Steps**

1. Use a desktop browser on a link of about 600 kbit/s.
2. Open `/play?mode=sol` and wait for the flight to start.
3. Choose **Flights → Earth Return → Prepare return**.
4. When it is refused, choose **Try again**, as the panel suggests.

**Expected:** the maps finish downloading, or the panel says the connection is
too slow.

**What happened:** after 25–35 seconds the panel says "Descent checks could not
finish. Your orbit is paused. Retry or go back." Each retry discards the
partial maps and starts them again, so it fails the same way. The message does
not mention the connection, so it reads like a problem with the orbit.

| Link | First attempt | Retries |
| --- | --- | --- |
| 400 kbit/s | refused, 1 of 1 | refused, 2 of 2 |
| 600 kbit/s | refused, 2 of 2 | refused, 8 of 8 |
| 1 Mbit/s | refused, 4 of 4 | worked, 2 of 2 followed to the end |
| 1.6 and 2 Mbit/s | worked, 1 of 1 each | not needed |

**Source:** [`tools/flight/flying-return/index.ts:56`](../../../../tools/flight/flying-return/index.ts)
aborts all the maps 20 seconds after they start. A desktop needs
`day-8192.webp` (1.78 MB) and `lights-8192.bin` (0.91 MB) in that window, which
takes about 1.1 Mbit/s. The day map alone needs about 710 kbit/s. `returnMapWidth` in
`src/flight/viewQuality.ts:6` picks the 8192 maps from the device's texture
limit, so the Low preset does not help. The first attempt can also fail earlier,
at the 25 second limit in `tools/flight/ready-receiver/entry.ts:21`, while the
1.83 MB (compressed) contact program downloads. That one recovers on retry.
The generic message comes from `failed()` in
`tools/flight/orbit-transfer/index.ts`.

**Attempts to disprove it:** requests were finishing at the full link rate up to
the moment the browser reported the maps as aborted. The same script prepares
the return at 1.6 and 2 Mbit/s, so neither the proxy nor software rendering
causes it. The orbit and save are kept each time. Compact (phone) layouts use
the 4096 maps and were not tested.

Screenshot: [refused at 1 Mbit/s](earth-return-refused-1mbit.png).

### 2. Misleading · The loading screen says "You can wait", then gives up while Earth is still downloading

**Steps**

1. In a fresh profile on a link of about 400 kbit/s, open `/play?mode=sol`.
2. The page says "Flight graphics are taking longer than usual. You can wait or
   retry." Wait.

**Expected:** waiting works for as long as the download is progressing.

**What happened:** about 17 seconds after that message, the page stops with
"Earth imagery could not load. Check your connection and restart flight." Two
of the three maps had arrived and the third was in progress.

| Link | Waiting | Restart flight |
| --- | --- | --- |
| 200 kbit/s | failed, 1 of 1 | failed twice more, flew on the fourth load |
| 400 kbit/s | failed, 2 of 2 | flew, 2 of 2 |
| 750 kbit/s, 1 and 1.6 Mbit/s | flew, 1 of 1 each | not needed |

Restarting gets there because finished maps are cached. Nothing is lost.

**Source:** `earthDecoder` in `src/flight/earthStream.ts:53` gives every map 20
seconds, counted from the request and including time shared with the others.
`src/flight/view.ts:519-524` then throws "Earth textures unavailable", with its
own 25 second limit behind that. The promise is in `src/flight/journey.ts:140`.

**Attempts to disprove it:** the failure falls 20 seconds after the maps are
requested, at a point set by the clock rather than by drawing speed. The
existing test "waiting for slow Earth imagery is distinct from a failed launch"
holds one map only until the message appears, so it does not reach the limit.

Screenshot: [gave up at 400 kbit/s](slow-start-gave-up-400kbit.png).

## Suspected

None.

## Preferences

- Atlas search finds nothing for "tau ceti" or "epsilon eridani", although both
  stars can be visited as Gl 71 and Ran.
- A nonsense search under the default **Can visit** filter still suggests "Try
  All stars".
- The journal titles unsurveyed visits with raw IDs such as
  `gen/1/10,0,0/0/disk/p0`, and shows times as raw TDB seconds
  (`src/ui/journal.ts:174` and `:270`).
- Some generated systems skip a number, such as World 5. Atlas and Autopilot
  agree with each other, so it is only a naming gap.
- After a touchdown on the sea, the flight ends with "Water or shoreline" as the
  whole explanation. "Landed on water" would read better.

## Covered, with no fault found

**Earth Return**
- One complete run: Prepare, Transfer, Begin, Brake, Approach, Descend, Lower,
  Land, Depart, Ascend, Hover, Close. Landed with 4,782 kg of fuel and finished
  with 4,055 kg.
- Wait until the decision expires. It ends at 830.0 m as promised, then **Return
  to menu** works.
- Pause freezes the flight. Abort while clearing the station, then **Restart**,
  brings back the saved survey and sample. Resizing while landed is safe.
- Losing the connection after Prepare does not stop Transfer.
- From a loaded Earth flight and from Sandbox, the refusal explains why.
  **Fresh orbit** warns about the save, then leads to a prepared return. The
  earlier save was still there.
- There is no free-flown deorbit in this sequence, so steep and shallow entries
  cannot be chosen. The landing site is fixed on land.

**Landing on water,** flown in Sandbox from a dry approach 3 m from the shore:
the deck shows "Water or shoreline · Check site" from 25 m, and touching down
ends the flight with that reason.

**Shared links**
- Opened where stated: Moon at three sites including both poles, Mars, Earth,
  Titan, and orbits of Earth, Venus, Jupiter and the Sun, with the highest
  valid seed.
- Refused with an explanation: open ocean, Phobos and Jupiter as landing sites,
  latitude 91, `1e1`, `MOON`, an oversized seed and an unknown Observatory key.
- Tried across a fresh profile and one with a saved Earth flight, not every link
  in both. Saves did not change. Observatory links over a saved flight open the
  target, then offer the saved flight.
- Copy link from orbit, from a dry approach and from the Observatory gave the
  matching link. Over water it falls back to an orbit link, so it never produced
  a site the game would refuse.
- A shared approach over an occupied Sandbox slot asks **Fly here?** first.

**Observatory and photos**
- All eight targets and their alternate modes, capture, close
  and context loss.
- Photo mode: drag, capture, download, retake, resize, Escape, and the previous
  warp or pause restored.

**Atlas, System chart and journal**
- Search, filters, regions, visits, star details, review and confirm of a jump.
  Fuel and cooldown matched the quote.
- System chart bodies and distances agree with the target panel in Sol and in
  one generated system.
- Journal, Flights and saved-flight counts agree after a survey, a context loss
  and a jump.

**Page lifecycle**
- A 15 second freeze at 100× warp, resizing from 320×480 to 1920×1080, pixel
  density 1–3, WebGL context loss in flight and in the Observatory, and all four
  graphics presets in flight.
- Failed Earth maps and star catalogue, then recovery. Going offline in flight:
  each panel worked or explained itself.
- A failed Observatory download recovers without a reload in Chromium, Firefox
  and WebKit.
- An installed launch at `/play` for a new and a returning guest. This emulated
  standalone mode in a tab.
- Eight flight switches: heap went from 13.9 to 18.6 MB with steps getting
  smaller, while page nodes, listeners, canvases and workers stayed level.

## Not covered

- A really hidden tab. Headless Chromium kept reporting the page as visible, so
  only the freeze was tested.
- A sleep of hours, a real installed app, Safari and real graphics hardware.
- Climb and Sunset in Earth Return, and aborting later than the station
  departure.
- Reloading while offline shows the browser's own error page. The game has no
  offline support and I found no promise of it.
- The heap over a session much longer than eight switches.
