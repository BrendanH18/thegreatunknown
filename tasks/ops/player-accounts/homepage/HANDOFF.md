# The Great Unknown homepage

The public page uses [about.html](../../../../public/about.html) and
[home.css](../../../../public/home.css). The account-enabled host puts
**Sign in and play** first with **Play as guest** as a text link. Both
the opening and closing actions change to **Continue playing** and
**Account** for a selected local pilot. The flight and account pages
verify the session. A host without accounts offers **Play now**.

New guests enter the [first flight briefing](../HANDOFF.md#first-flight)
from either launch group. Returning pilots, direct game links and the
original Railway root keep the quick route into the game. Detailed save
instructions live in the game and account screens.

## Captures

The three opening JPEGs are original frames from the game at `950d0044`. The
capture used the Chromium WebGPU renderer on SwiftShader with the High
preset, a fixed presentation clock and the HUD behind the flight canvas.
The source was the [flight capture driver](../../../../tools/perf/flight50/still.mjs)
with the viewport and JPEG output set for the page.

- `home-earth.jpg` shows the opening Sol flight at full thrust after
  three 100 ms advances. The frame is 2080 × 1300.
- `home-jupiter.jpg` and `home-saturn.jpg` show the standard Sandbox
  starting orbits. Both are 1680 × 1050.

The three files total 587,378 bytes. The thumbnail selectors reuse those
files. The additional gameplay images were captured on `bx_h2hd282a`
through the controls of a local build. They load lazily. The planner,
return and atlas links open the full 1280 × 800 captures in a new tab.

- `home-planner.jpg` shows a Moon transfer draft in the Orbit planner.
- `home-return.jpg` shows the Earth Return display during descent.
- `home-atlas.jpg` shows the local stellar neighbourhood in Galaxy atlas.
- `home-lens.jpg` is a 1920 × 1000 Observatory view of the black hole.

See the [project credits](../../../../CREDITS.md) for the Earth imagery,
catalogue and generated materials.

## Verification on Boat

The frozen install through Socket Firewall, the Vite capture build and
Prettier checks passed on `bx_8wc7c8ng`. A local HTTP fixture served the
page with and without the host's sign-in link. Chromium, Chrome and
WebKit passed layout checks at eight sizes from 320 × 568 to 1920 × 1080.
With scripts disabled the privacy and guest links had the expected
destinations. Both touch and keyboard input changed the scene.
A separate run with the session helper checked
fresh and returning labels, routes and button emphasis using a synthetic
profile. These checks cover the page and its local controls. Live Clerk
authentication and physical device checks remain separate. Boat confirmed
deletion of `bx_8wc7c8ng` after the checks.

Following [Fable's review](../../../../reviews/LOG.md), the lead kept
the opening, replaced the save instructions with examples of play,
gave the Observatory a full-width image, compacted the three flight modes
and repeated both launch options above the privacy and credit links.
The owner chose to keep sign-in primary. Local browser checks on the
new layout covered Chromium at 320, 768, 980, 1440 and 1920 CSS pixels
and WebKit at 360, 390, 844 and 1300. They checked link order and size,
image placement, horizontal overflow, gallery controls and the absence
of requests for player data.

| Desktop | Phone |
| --- | --- |
| [Earth and full page](chromium-1440.jpg) | [WebKit full page](webkit-390.jpg) |
| [Saturn view](Saturn-1440.jpg) | [Returning player](returning-390.jpg) |
