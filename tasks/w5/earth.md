TASK: Create a cinematic day-to-night Earth material and atmosphere visible from orbit.
BRANCH: feat/w5/earth
WORKTREE: ~/tgu-worktrees/w5
RUN ON: tgu-run-w5 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/planet/, public/worlds/earth/, tools/worlds/, shaders/planet/, adjacent tests, tasks/w5/earth/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createWorldFactory: CreateWorldFactory<Object3D>, surface: Surface. Import from three/webgpu and three/tsl, no other stream.
CONTEXT: Read tasks/ART.md. M2 precursor to M4. High quality Earth is the hero of the opening shot. Integrate NASA Blue Marble Next Generation, Black Marble and an actual cloud field if licensed. Fallback for other bodies. Asset generation and all rendering in Boat. Never fetch assets from Pi. Commit optimized textures, reproducible tools and hashes, leaving raw sources untracked. Flag NASA asset origins outside sfw coverage. Include exact source URLs, copyright, attribution, modifications and wire size in handoff.
DEFINITION OF DONE:
  - True to scale. Light vector and camera are relative to body, +Z north. TSL with linear-space day/night, smooth terminator, warm selective city lights, cloud shadows/parallax, deep ocean glint, thin sunlit blue atmosphere transitioning to space. No fixed sky or star bitmap. Avoid exaggerated glow.
  - Test with real three WebGPURenderer on WebGL2 and preferably WebGPU. Iterate on screenshots of day, dusk and close orbit. No shader errors, visible pole artifacts or lighting seams. Verify dispose and hot path allocations.
  - Budget ≤5 MB for initial compressed Earth textures. Higher detail streams separately. Use same-origin, licensed data with a small reproducible manifest. Cover coordinates and physics with tests.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w5/earth/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
