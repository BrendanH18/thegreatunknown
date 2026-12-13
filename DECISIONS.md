# Decision record

## 2026-12-13 · Bootstrap

- The existing private BrendanH18/thegreatunknown repo was empty. The Pi
  checkout at /home/pi/code/thegreatunknown also resolves as ~/thegreatunknown.
  Use the first feature ref for bootstrapping. Only set the GitHub default
  to main once the entire initial tree has been reviewed. No unreviewed
  root commit on main.
- T3 owns the isolated Git worktrees for delegated Pi sessions. Keep
  ~/tgu-worktrees/{stream,review} as aliases to their actual locations.
  Use one review checkout per run, read-only by assignment. Use up to three
  concurrent Fable reviews, independent of the stream count. Gate concurrency
  on swap activity and sustained load. Preserve progress on disk between runs.
- Use normal private exact-stop snapshots with a TTL on every live fork.
  The default machine has four virtual CPUs and software graphics. No account
  environment injection. Operational evidence goes in ignored artifacts/.
  Keep recent verdicts there as well as summarizing them in reviews/LOG.md
  in the next reviewed change. Tag each approved tree with the review ID.
- Tests run on Linux in Boat. Linux WebKit checks functional compatibility.
  Device-specific speed, memory, thermal behavior and native Safari remain
  separate acceptance gates. A claimed GPU identity in a browser is insufficient
  evidence of hardware acceleration. The base reports llvmpipe in glxinfo.
- Use Three.js WebGPURenderer and TSL with logarithmic depth on both backends.
  This retains programmable shared materials and WebGL2 support. See
  [WebGPURenderer options](https://threejs.org/docs/pages/WebGPURenderer.html).
  Keep graphics objects at the rendering boundary. No framework in the loop.
- The first playable view is a live Earth orbit. Compose a sunlit curved
  horizon, shadow detail, an original flight vehicle with a readable silhouette,
  restrained starlight, thin white nav markings and amber interactions.
  Keep flight visible during onboarding and support touch from the outset.
- Use J2000 ecliptic SI coordinates, +Z north. Render using the same
  right-handed axes, with explicit attitude transforms for models and cameras.
  Use JS doubles and translate between nearby frames before any GPU conversion.
  No single galaxy-scale vector ever becomes a local navigation coordinate.
- Treat real orbital data as dated approximations with documented epochs,
  reference planes and limitations. See [JPL planetary fits](https://ssd.jpl.nasa.gov/planets/approx_pos.html)
  and [satellite elements](https://ssd.jpl.nasa.gov/sats/elem/).
