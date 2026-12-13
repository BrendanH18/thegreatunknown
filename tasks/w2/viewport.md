TASK: Build M1 camera-relative space and precision fixtures on the M0 renderer.
BRANCH: feat/w2/viewport
WORKTREE: ~/tgu-worktrees/w2
RUN ON: tgu-run-w2 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/render/, shaders/render/, colocated tests, tasks/w2/viewport/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createRenderer(canvas, worlds?, debris?) and Renderer, CameraPose, WorldVisual<Object3D>
CONTEXT: M1 only. Read tasks/ART.md. Consume W1 public relativeState and bodyRotation. W2 owns the private rebase. W5 is injected. Use a small separated presentation fixture for browser proof.
DEFINITION OF DONE:
  - Three WebGPURenderer and TSL with WebGL2 fallback, log depth and ACES. Handle unsupported devices, context loss, resize, disposal, object reuse and errors. Preserve the M0 clear and recovery. Render a debug precision fixture only with explicit opt-in.
  - Camera-relative double math and angular transitions. Prove nested near detail survives galactic offsets and 10 m to 1 AU. Keep W5 hooks functional. Display backend on demand.
  - Capture Chromium, Chrome and WebKit production scenes. Provide real pixel assertions, GPU warnings, CPU measurements and exact reproduction commands.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w2/viewport/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
