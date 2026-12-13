TASK: Build reusable physically scaled stellar, lunar, rocky, ring and gas-giant orbital materials.
BRANCH: feat/w5/worlds
WORKTREE: ~/tgu-worktrees/w5
RUN ON: tgu-run-w5 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/planet/, shaders/planet/, public/worlds/ except earth, tools/worlds/ except earth, adjacent tests, tasks/w5/worlds/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — WorldVisual<Object3D>, CreateWorldFactory and Body from INTERFACES.md
CONTEXT: M2. Retain the current NASA Earth. Follow tasks/ART.md. Prioritize the Sun, Moon, Mars, Jupiter and Saturn. Use deterministic procedural materials with original shading. Changes must fit both Three backends. Dedicated M4 terrain and spectral transport tasks follow.
DEFINITION OF DONE:
  - Support all M2 objects with orientation and correct solar phase. Resolve bright limb-darkened granulated Sun, soft corona, relief-shaded crater and mare structure on the Moon, cap and canyon character on Mars, latitude bands, animated vortices and variable-latitude rotation on giants. Reuse common materials where possible.
  - Use supplied ring inner/outer radii. Match equatorial plane and occlusion by the planet. Show near-side transparency and self shadow. Avoid ringing, flicker and edge seams. Bound texture size and startup cost, release all GPU resources, and degrade gracefully for small angular sizes.
  - Capture and inspect Chromium WebGPU and WebGL2 plus compact WebKit. Assert phase/orientation, meaningful distinct worlds, ring occlusion and cleanup with tests. Report fixture commands and actual wire, CPU and GPU resource estimates. Keep approximate elements explicit. Split into independent smaller deliveries as needed.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w5/worlds/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
