# The Great Unknown homepage

The public page uses [about.html](../../../../public/about.html) and
[home.css](../../../../public/home.css). The default document offers
guest play. The account-enabled host exposes the sign-in link. The
homepage session helper changes the two labels for a selected local
pilot. The flight or account page verifies the session.

## Captures

The three JPEGs are original frames from the game at `950d0044`. The
capture used the Chromium WebGPU renderer on SwiftShader with the High
preset, a fixed presentation clock and the HUD behind the flight canvas.
The source was the [flight capture driver](../../../../tools/perf/flight50/still.mjs)
with the viewport and JPEG output set for the page.

- `home-earth.jpg` shows the opening Sol flight at full thrust after
  three 100 ms advances. The frame is 2080 × 1300.
- `home-jupiter.jpg` and `home-saturn.jpg` show the standard Sandbox
  starting orbits. Both are 1680 × 1050.

The three files total 587,378 bytes. The thumbnail selectors reuse those
files. See the [project credits](../../../../CREDITS.md) for the Earth
imagery, catalogue and generated materials.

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

| Desktop | Phone |
| --- | --- |
| [Earth and full page](chromium-1440.jpg) | [WebKit full page](webkit-390.jpg) |
| [Saturn view](Saturn-1440.jpg) | [Returning player](returning-390.jpg) |
