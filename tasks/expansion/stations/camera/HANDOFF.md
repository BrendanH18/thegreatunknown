# Station camera

Based on `706bfe56`. Call `createPortCamera().read(flight, aspect)` on the
presentation flight in chase while controlling a local station or berthed.
Create one rig per flight, borrow each pose for one draw, expose its
`stats()` and dispose it with the flight. The ship and port positions must
share the primary frame. The rig uses the sampled attitude and positions
directly, without another clock or an easing timer.

The view fits the hull and station inside the open rectangle below the top
70 px. It reserves the bottom 40% at aspect ≤ 1 and the rightmost 340 px
or 40% in landscape, whichever is smaller. The camera follows the radial
horizon and swings toward the elevated +X flank on approach. It holds the
same composition inside the capture envelope and while changing equipment.
The full station fits at 160 m. Near the lip the 13 m radius around the
approach lights takes priority over outlying trusses.

## Boat checks

Ran on `bx_q8jnk5r3` with Orbit's `src/physics/ports.ts` from `f47a6644`
added only in the sandbox. The eight new tests use analytical fixtures.
All 38 tests in portCamera, arrival, photoPose and walkCamera passed, as
did `pnpm typecheck`, ESLint and Prettier checks on the two camera files.
A temporary probe checked the berth at three epochs for each of the five
ports. All gave the same port-relative eye to four decimal places.
The sampled eye stayed more than 19.5 m outside the 55 m by 42 m radius
and depth envelope. The centred sight line to the lip cleared the ship
centre by more than 13.5 m at 25–1000 m in the sampled views.

## Evidence and remaining checks

The ignored `artifacts/expansion/stations/camera/` in this checkout holds
`probe.log`, the temporary fixtures and PNGs named by width and axial
distance. Chromium with software WebGL2 rendered the stock skiff at
390×844, 568×320 and 1440×900. Compare 160, 40 and 8.4 m in order.
The 160 m shot uses the Earth opening attitude. The others use an aligned
ship. The station, green instrument blocks, lighting and deck masks are
stand-ins. The fixture copies the WebGL canvas to a visible canvas before
capture to avoid partial headless screenshots under opaque controls.

Check the actual Yard lights, Skiff equipment, Deck and entry from ordinary
chase in the integrated game. A missed pass behind the station widens and
turns the view to show the escape route. Solid structure can still occlude
the lip or the ship on off-axis paths. No native device or live play
verification was performed here.
