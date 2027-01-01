# thegreatunknown

Read PLAN.md, PROGRESS.md, DECISIONS.md and INTERFACES.md before resuming.
Keep them current. Project rules live here, project settings and hooks in
tracked files. CLAUDE.md imports exactly this file. Never ignore shared
settings or store knowledge in agent memory.

## Execution

* Run agents and Claude Code on pi5 only. The Pi is for editing files, Git,
  orchestration and system status. Check memory and load with `free -h` and
  `uptime`. Pause low-priority work for active swapping or sustained load > 4.
* Never use Fable for reviews. Use Claude Opus 5.6 at high effort for
  reviews, rechecks and sign-offs across this project. In T3 select
  `claudeAgent` with model `claude-opus-5-6` and `effort=high`.
  Give each reviewer a separate read-only worktree and a finite Boat
  lease. Stage up to seven reviewers while Pi load and swap checks are
  clear. Earlier review records are historical. Have Opus 5.6 High
  independently review the combined gameplay repairs and corrections.
* For the autosave and browser transfer update, split implementation
  across subagents and have Gemini Neon review as the work develops.
* For the December 19 orbital graphics update, split implementation across
  subagents. Have Claude Opus 5.6 High and Gemini Neon review the work as
  it develops. The lead may use RunPod for GPU runs within the existing
  budget and operating limits below.
* For the gameplay expansion, use up to ten Codex GPT-6.3 Astra builders
  and seven independent Claude Opus 5.6 High reviewers. Stage them as Pi
  load and memory allow. Give each an isolated checkout, an explicit task
  and a short Boat lease. Keep reviews focused on material defects and
  real player journeys, aiming for 5–15 minutes per pass. Agree on shared
  types and versioned local and cloud save migrations before splitting work.
  RunPod remains limited to the approved offline GPU work and budget below.
* For the December 27 pre-promotion polish pass, the owner asked for at
  least 20 subagents. Stage focused implementation, playthroughs and
  independent reviews as Pi capacity permits. Judge the combined game
  through the eyes of a new pilot and a returning pilot. Give tutorial
  recovery, automatic saving and the clarity of real controls particular
  attention. Check designs in play on desktop and touch layouts.
* For the follow-up to that pass, the owner wants Claude to check the
  combined work and look for basic gameplay mistakes beyond the changed
  files. Compare what the player is told with what the ship, controls
  and saved flight actually do. Record coverage gaps and reproducible
  findings separately from preferences and unverified suspicions.
* For the 28 December gameplay repairs, the owner wants the findings
  fixed across a large group of subagents and Claude to review all
  changes. Stage the work as for the polish pass. Recheck the combined
  game, the new tests and every subsequent correction.
* For the 30 December multi-model pass, the owner wants another staged
  review, repair and recheck of the whole game, shared between Claude
  Opus 5.6, Codex GPT-6.3 Astra at xhigh and Gemini Neon at medium. In T3
  use `claudeAgent` / `claude-opus-5-6` with `effort=high`, `codex` /
  `gpt-6.3-astra` with `reasoningEffort=xhigh` and `antigravity` /
  `gemini-4-neon` with `thought_level=medium`. All three review and
  repair in this pass. A different model reviews each repair, and Opus
  gives the combined sign-off. Follow tasks/ops/multi-model.md.
* For the player-experience review of 31 December, the owner asked for many
  more agents and more load. Run it as a large swarm, beyond seven reviewers
  at once and the usual load limit. Keep the memory, swap and disk checks.
  Follow tasks/ops/multi-model/experience/SWARM.md.
* The owner approved building the seven fixes at the top of that review's
  report on 31 December. Codex GPT-6.3 Astra builds them, Claude Opus 5.6
  High reviews each one and the combined game. Follow
  tasks/ops/multi-model/fixes/BUILD.md. Show the owner the result before
  publishing anything.
* Except for the GPU work below, every project command runs on Boat, including
  installs, linters, builds, tests, servers, browsers, profiling, data generation
  and CI. Use ops/BOAT.md and ops/SANDBOXES.md. Start each fork with an
  explicit --ttl in seconds, extend as needed and stop or delete it as soon
  as done. Never disable auto-stop. Keep agent credentials on the Pi.
  Never log secrets.
* The owner approved RunPod for offline GPU rendering, asset generation and
  hardware profiling only. Only the lead holds the key or operates paid
  jobs, including stopping and terminating them. For the M7 and M8 run,
  keep all new charges at or below US$8.00 combined and leave US$1.50
  for the other project. Keep within the US$9.57 lifetime project cap,
  including storage and failed jobs. Verify the live balance. Use existing
  prepaid credits only, with no top-ups or postpaid charges. Leave other
  projects' resources alone and follow ops/RUNPOD.md.
  Prepare jobs on Boat, set automatic stop at creation and terminate promptly
  after retrieving results. Keep CI, builds and preview hosting on Boat.
* Before installing anything on the Mac, tell the owner what you want to
  install, why and the exact command. Wait for explicit approval. This
  covers apps, Homebrew formulae and casks, language runtimes, global
  tools, shell installers such as `curl | sh`, binaries and project
  dependencies. Never work around it by downloading into the project.
  Installation on pi5 and Boat needs no extra permission, with project
  execution confined to the compute rules above.
  Only the owner may open the hosted browser self-test on the Mac.
  Use Codex gpt-6.3-astra for computer use, choosing effort for the task.
  Supply screenshots to the independent reviewer for visual assessment.
* The owner exempts this project from the general Socket Firewall rule.
  Do not install or use Socket Firewall (`sfw`) for project commands,
  Boat sandboxes, CI or Railway builds. Use the package manager directly
  and keep Socket's GitHub Project Report and Pull Request Alerts enabled.
  Use `pnpm install --frozen-lockfile` for reproducible builds.
  When pi5's noninteractive shell cannot find Node, use
  `export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"`.
* Private Linux amd64 CI uses `runs-on: boat`. Only private jobs that
  Boat cannot run may use standard GitHub-hosted runners. Public
  repositories use standard GitHub-hosted runners for all jobs.
  Use ubuntu-24.04, ubuntu-24.04-arm, ubuntu-22.04 for older glibc,
  macos-26, macos-15-intel or windows-latest as appropriate.
  Never use Namespace or larger paid runners. Ask before adding a
  paid service, changing the core stack or dropping any feature.
* A task card assigns scope and a Boat ID. Stay within it. Ask the integrator
  for interface changes. Provide meaningful tests and evidence, including
  screenshots for visual work, and a task-local HANDOFF.md with remaining
  risks. Record review outcomes under reviews/. Report factual results only.

## Milestone delivery for the current run

* Prioritise a playable milestone on main. Integrate the existing systems,
  verify the player journey and PLAN.md criteria, obtain independent Opus 5.6
  High approval and publish the reviewed build for the owner. Ship M4 first,
  then M5 through M8 in order, keeping the full feature set.
* Review the actual integration for crashes, hangs, leaks, gate failures,
  incorrect physics, broken play, unreadable or overlapping controls and
  visible defects against docs/ART_DIRECTION.md. Aim for 30–60 minute reviews.
  Use representative desktop and mobile breakpoints and focused failure tests.
* A stable landing, sustained support and a clean powered takeoff count.
  Do not start separate studies for microscopic contact tolerances, single
  pixel or colour changes, one-frame rounding, exhaustive viewport censuses
  or long mutation campaigns. Preserve real failure evidence and fix material
  issues directly in the milestone candidate.

## Implementation

* Do not use Supabase in this project.
* Use the existing always-on Railway service for game hosting and Clerk for
  player authentication with email codes, Google and GitHub. The domain is
  thegreatunknown.space on Cloudflare DNS. Keep the existing Railway URL
  available for local save transfers.
* Use Canadian spelling in player-facing copy, including colours and metres.
* Lead the homepage with the game and real flight views. When accounts
  are available, the header offers **Sign in** and both launch groups
  lead with **Get started** for registration. Offer guest play second.
  Show **Continue playing** first for a selected pilot or a guest with
  a local save. Use real gameplay
  captures for landings, walks, stations, refits and return missions in
  the README and on the homepage. Keep homepage screenshots inline
  without links to image files. Make both flight modes and both Exploration starts launchable
  there. Keep a short cloud save note near the launch buttons and a
  GitHub link in the footer. Keep detailed save instructions in the
  account and game UI.
* Offer two flight modes. Default to Exploration, with Earth recommended
  for a first flight and The Great Unknown as a seeded distant start.
  Keep Sandbox separate, with all ship upgrades and free service. Preserve
  independent Earth, The Great Unknown and Sandbox flights, the existing
  save keys and launch links, and each start’s opening objectives.
* Save flight progress automatically. Guests stay in this browser.
  A signed-in pilot's flights sync automatically to their account,
  including progress made offline once the connection returns. Keep
  manual saving out of the game. At signup and in account settings,
  offer to transfer all existing browser flights to the cloud.
  Keep the originals and protect conflicting progress on other devices.
  Resume the latest flight on ordinary entry. Show location, survey
  progress and the real save date when known. Preserve older saves and
  keep special launch links independent of resume.
* The homepage's **Try a Moon landing** link opens the landing directly and
  skips the first-flight briefing. The owner accepted this exception on
  31 December 2026. Offer the lesson when that guest first reaches Earth.
* Use the Earth hero and the canonical root address for social previews
  of the homepage and game. Keep both pages installable, with a standalone
  launch into `/play`, the horizon icon and the dark `#070b11` theme.
* Share locations as clean `/play` links to a fresh Sandbox orbit, a
  safe landing approach or an Observatory view. Exclude player and save
  data. Preserve guest and account slots and existing device test URLs.
  Keep the game and shared links crawlable with a static `noindex`
  directive. List only the canonical introduction and privacy URLs on
  the custom domain in the sitemap. Disallow crawling of account and API paths.
* Offer new accounts and first-time guests the same skippable, replayable
  first flight tutorial in a single briefing. Explain cloud saves before
  a signed-in pilot chooses a flight. First-time guests go straight to the
  flight briefing from the homepage or plain `/play`, without sign-in or
  cloud setup. Guide mistakes at the affected control and recognise a
  correctly flown tutorial burn even if the pilot skips the comparison.
* Keep the public privacy policy readable without JavaScript. Publish
  the owner's chosen support address as a direct email link on that page.
  Explain the providers, save contents, retention and deletion controls.
* Enable Sentry error reporting only with a valid public `SENTRY_DSN`.
  Report code locations and the build revision. Keep accounts, saves,
  credentials, and free-form messages out of reports. Leave replay,
  performance tracing, and behavioral tracking off.
* The root URL is a one-page introduction to the game. Offer sign-in and
  guest play, with the actual game at `/play`. Make player accounts
  accessible directly from the flight dashboard. Keep guest saves local.
* Test player accounts in the same Railway project's separate `Dev`
  environment with Clerk development and isolated test storage. Keep test
  credentials and data separate from production.
* Physics first. Use SI, JS doubles, inertial parent-relative states and
  camera-relative GPU inputs. Keep approximations and gameplay assists visible.
* Strict TypeScript, Vite, pnpm, ESLint and Prettier. Explain any unavoidable
  explicit any in a comment. Use Three WebGPURenderer and TSL, WebGL2 fallback,
  Rapier WASM only for local contact. Justify Rust hot paths with measurements.
* One explicit seeded PRNG. No Math.random, per-frame object churn or heavy
  render-loop UI. Give every subsystem debug stats for the backtick overlay.
  Track resources and dispose them. Include accessibility and mobile input.
* Record provenance and licenses in CREDITS.md before distributing data,
  assets or third-party code. Keep streamed content out of the initial budget.
* For native Apple evidence provide the hosted browser self-test with local
  export on Mac, iPhone and iPad. Never require a local tool install, terminal
  command or automatic results upload. See tasks/w10/device.md.

## Art, interaction and sound

* For M4–M8 work, read [the art and UX direction](docs/ART_DIRECTION.md).
  Apply its visual review criteria to the play view and transitions.
  Flag the M4 and M7 hosted previews for the owner's visual inspection.
