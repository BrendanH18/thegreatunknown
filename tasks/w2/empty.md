TASK: Render the M0 empty scene on both Three backends and handle startup, fallback and teardown.
BRANCH: feat/w2/empty
WORKTREE: ~/tgu-worktrees/w2
RUN ON: tgu-run-w2 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/render/, src/main.ts, colocated tests, tasks/w2/empty/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createRenderer(canvas) and Renderer, ignoring draw arguments and drawing an empty scene on resize from INTERFACES.md. Match the supplied canvas and HUD hooks.
CONTEXT: M0 only. Accept src/main.ts after W10 hands it over. W10's provisional toolchain is in the provided checkout. Defer all M1 work including precision and flight to a second task after architecture approval. Keep empty scene honest, visible and efficient. Test on Chromium, Chrome, WebKit. Chromium software WebGPU works with --enable-unsafe-webgpu --enable-unsafe-swiftshader --use-angle=swiftshader --enable-features=Vulkan.
DEFINITION OF DONE:
  - Initialize Three WebGPURenderer, configured logarithmic depth, ACES and WebGL2 fallback. Render a real empty scene with a distinctive deep midnight clear. Preserve no-script fallback. Resize safely, cap pixel ratio, detect context loss and offer recovery, surface backend diagnostic and handle unsupported devices and errors.
  - Verify actual drawn pixels on the canvas, no errors or leaked GPU resources. Reuse objects. Do not animate a static clear needlessly. No mock widgets or fake game data. Provide screenshots at 3 sizes, frame times, exact flags and reproduction steps.
  - Keep the initialization usable for future W2 viewport. No simulation, frame logic or other M1 implementation in this task. Return src/main.ts to the lead at handoff.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w2/empty/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
