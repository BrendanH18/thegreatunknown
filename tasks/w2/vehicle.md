TASK: Design an original PBR modular survey craft for the chase camera.
BRANCH: feat/w2/vehicle
WORKTREE: ~/tgu-worktrees/w2
RUN ON: tgu-run-w2 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/render/, shaders/render/, adjacent tests, tasks/w2/vehicle/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — Renderer and presentation Session, inertial camera and body-local ship attitudes
CONTEXT: See tasks/ART.md. First stage is the chase exterior, pressure-aware exhaust and faithful attitude. A separate follow-up will build cockpit instruments. Use procedural original geometry and physical materials.
DEFINITION OF DONE:
  - Design a coherent working explorer with recognisable silhouette from engine view, plausible tanks, trusses, panels and radiators, service markings and pressure-varying engine plumes. No exhaust on coast. Focus on hero resolution with clear distance LOD.
  - Use shared geometry and instancing, limited draw calls, physically lit surfaces, a sharp edge and readable negative space. Inspect a full orbit turntable with size, lighting and GPU test variants. Capture chase composition, profile and close material details.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w2/vehicle/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
