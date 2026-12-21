# Launch page and flight instruments

Base `4b9b4c82`. Use a fresh browser on the main game address.
From Flight modes, try Sol Campaign, The Great Unknown or Sandbox.
A new pilot can choose the live Sol tutorial from any briefing.
A returning pilot who selected an account sees **Continue playing**
first. Open **Flights → New & saved flights** to load a saved flight.

## Assignments

| Area | Builder | Boat | Check |
| --- | --- | --- | --- |
| [Flight selection](modes/HANDOFF.md) | LP-MODES | `bx_cvgvf8xc` | Guest, selected pilot, blocked storage and restart |
| [Sound and invitation](sound/HANDOFF.md) | LP-SOUND | `bx_s442agau` | Sound, keyboard access, touch, clear cockpit |
| [Flight instruments](entry/HANDOFF.md) | LP-ENTRY | `bx_kf8sbf8x` | Heat, warnings, rates and planner status |
| Integration | Lead | `bx_c3ejvd95`, `bx_tyrbwpvc` | Game captures, homepage, player journeys, combined instruments |

## Integration

The [README](../../../README.md) includes four shots taken through
ordinary controls on the production game. The Moon pilot took a sample
and turned back toward the ship. The guided approach closed on Meridian
from 160 m. The pilot chose Capture, serviced the ship and fitted
Cobalt and a Spectrometer. In Sandbox, the pilot named Earth Blue
Lantern, jumped out of Sol, accepted Return signal and came back for
a second reading. The Unknown briefing is a separate capture made
with the in-game camera on the matching Dev revision.

The hosted homepage uses a small local preference script. The static
game information page works without it. No change to the save format,
account provider, data retention or flight dynamics. The initial
Unknown and Sandbox flights use seed 1. To choose a custom seed, open
**Flights → New & saved flights → New flight**.

The first integrated run passed 28 unobstructed-view checks at four
sizes. The tightest powered view was 480 × 320 with 23,022 occupied
pixels against a 23,040 limit. A wider sound layout then exposed two
problems. At 375 px wide the sound choices covered the lesson, and
in wide landscape the pill crossed the cockpit display. The revised
layout reserves the extra toolbar row on narrow phones and clears
the display in landscape.

## Captures from Railway Dev

Each [mode card](../../../docs/evidence/launch/modes.png) opens its
own flight. The [first Unknown briefing](../../../docs/evidence/launch/briefing.jpg)
offers the choice of a distant starting world or a flying lesson over Earth.

The [phone](../../../docs/evidence/launch/phone.jpg) shows the normal
opening above Earth at 390 × 844. In the [cockpit](../../../docs/evidence/launch/cockpit.jpg)
at 1366 × 768 the lesson and sound controls clear the overhead display.
The [planner](../../../docs/evidence/launch/planner.jpg) shows a draft
10 m/s prograde burn. The status at the top of the editor remains visible
after scrolling to **Add burn**. These captures are from `debf4116`.

The lead kept the raw evidence locally in `artifacts/launch`, including
`web`, `gallery`, `alternates`, `fit`, `masks` and the three builder
folders. The captures used software WebGL2 on Boat. Touch dimensions
are emulated. Native Apple measurements remain separate.

## Release checks

The integrated `bb77f3e3` passed both independent [reviews](../../../reviews/LOG.md).
Boat `bx_24r26yvt` passed formatting, lint, type checks, the build,
2,536 tests and ten Chromium journeys. Local HTTPS and five browser
delivery checks passed on `bx_c3ejvd95`. Further instrument, planner,
sound, first flight and save checks ran on `bx_tyrbwpvc`.

On Railway Dev the three cards opened their own flight at 1280 × 800
and 390 × 844. Fresh profiles made no account requests. The Sol
cockpit, sound and Flights controls also worked at 768 × 1024,
844 × 390 and 1024 × 768. The flight menu identified the right
mode and seed after every launch. Six hosted journeys covered
walking, switching devices, station refits and mission progress
across star systems. The account tests used a separate test identity.
The hosted checks stopped at the public Clerk sign-in choices.

The reviewer’s phone capture caught a canvas resize. In Dev the
ready orbit chart measured 366 × 232 after editing and 530 × 178
in landscape, matching the displayed dimensions. See
`artifacts/launch/plot`. A final stylesheet adjustment places the
cloud icon in the first line of the note. The icon and label stayed
together at 320, 390, 942 and 1360 px.

For the final check at `debf4116`, LP-R3 approved the follow-up from
the diff and the captures. The lead ran the full suite on
`bx_24r26yvt` and checked Railway Dev deployment `b376b38b` from
`bx_svvgh2kj`. The private storage probe, all three flight choices
and the orbit chart checks passed. The first flight and cloud suites
ran separately against local fixtures in Chrome, Chromium and WebKit.

## Sharing and installation

The public and flight pages advertise the same Earth capture even
with scripts disabled. The host inventories the manifest and three
icon files, rejects other names and checks the MIME types and actual
PNG sizes on HTTPS and Railway. The manifest does not cache a release.
To try it, use the browser's Install action, then launch The Great
Unknown from the installed icon. It opens `/play` with a network
connection. The app uses the archive and session available to that
browser profile.

On Boat `bx_svvgh2kj` the local build passed 29 host tests, 20 HTTP
and browser checks, local HTTPS and five cold starts. Chrome reported
no manifest or installation errors. The automated DevTools install
defaulted to a browser tab. Using the address bar's Install button
and reopening the installed game produced a separate standalone
window, an isolated flight and no account requests. These checks
did not publish a social post or cover native Apple devices.

LP-R4 approved `70cb3aab`. On Railway Dev `f754ccfa`, the Earth
image, three icons and manifest matched the original bytes. The
home, About and Play documents all carried the share card. The
lead installed through Chrome's address bar and reopened the game.
From the installed flight, the lead started The Great Unknown with
seed 42, saved revision 1, closed that window, launched the app
again and loaded the same seed and revision. No account API requests
were made. The temporary Chrome install was removed.

The introduction now uses the browser's safe area. On a simulated
393 × 852 display with a 59 px status bar, the brand link begins
at 65.8 px. At 852 × 393 the links clear the 59 px side insets.
Neither size scrolled horizontally. The 23 focused browser and HTTP
cases passed on Boat. Chromium and Chrome exercise real CSS inset
values through emulation. WebKit checks the viewport and visible
navigation without simulated insets.

Opus approved the phone fix at `9429818c` after 12 repeat runs.
With the same app code on Railway Dev `72d86611`, all five footer
links cleared the simulated bottom inset in both orientations.
The address bar install, standalone launch, guest save and restore
passed again. The lead used Chrome on Boat `bx_svvgh2kj` with a
fresh profile, then removed the temporary installation.

In a second fresh Chrome profile the lead saved a Sol Campaign guest
flight in a normal browser tab, installed directly from `/play`, then
opened and loaded that same flight in the app window. Its seed and
revision were unchanged. These two tests cover the same Chrome
profile on one device. They do not establish shared storage between
different browsers or operating systems.

The release run at `9429818c` passed all 2,538 tests, type checks,
lint, formatting, production build, notices, local HTTPS, five cold
starts and 47 browser and HTTP cases on Boat `bx_6j8k3fuk`. The
largest transfer was 3,619,923 bytes. Railway Dev passed all six
hosted journeys, including the return to a renamed world and loading
the mission log after switching flights.

## Entry temperature while showing rates

A change in temperature alone can leave both rate lines unchanged.
The layout now follows the rounded temperature on every accepted
reading. In Rates, a vacuum at 300.5 K gets the full width rules
for a warm ship. At 300.49 K it uses the cool layout again. The
warning and page selection stay unchanged.

On Boat `bx_t9wb4hw9`, the new test failed against `597d0cb5` in
Chromium. After the fix, all 18 entry instrument cases passed across
Chromium, Chrome and WebKit. The production build, type checks, scoped
ESLint and Prettier passed. The original failure and browser captures
are in `artifacts/launch/entry` and `artifacts/w8/entry-instruments/lp-rates`.
