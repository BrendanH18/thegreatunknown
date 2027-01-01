# D11 · Photographs and marked moments

**Corrections to P12.** Photograph already works while Autopilot coasts. It refuses during steering and burns, during a pilot's guided burn, and on foot (`photos.ts`, `open`). Nothing in it refuses landed or docked. Flight code never requests the jump sound, so new stars get the ordinary click.

**Why it refuses.** No recorded reason found. Pause and Settings already stop the same burns. On foot there is a real obstacle: the photo camera orbits the ship, not the astronaut.

## 1. What the player sees

**Camera button.** Desktop: in the top bar after Recentre, titled "Photograph (B)", also on foot and at stations. Phone: a 44 px button at the left of the warp row in portrait, and between warp and the speaker in landscape. Frame loses its camera icon and gets a crosshair.

**First landing** (`O1/48`, `O3/37`). Nothing changes until the gear is stable. Then the landing panel's message reads **First landing · Moon**, with a **Photograph** button under Step outside and Launch. The panel stays open: it holds Launch, and Photograph hides it anyway.

**First docking** (`O1/24`). In the station panel, "Docked at Meridian" becomes **First docking · Meridian**, with **Photograph** beside it.

**New star** (`O1/64`). The ship is moving, so no banner, dialog or pause. The existing flight log line says for four seconds: **New star · TGU 0,0,10 0 · Drive ready in 43 s**.

**Preview.** Retake, **Save picture**, and **Share** where the browser can share files. Below: "Only the picture is shared." Where a location link exists, a separate **Copy link to this place** adds: "Opens a new Sandbox flight here, without your ship or save."

**Autopilot** (second step). `O1/31` is black sky. `O2/67`, another pilot's wait for the same departure, shows Earth after pressing Frame. On Engage, the outside camera turns to the world that looks largest, with its edge in view, and again at the start of each leg. Any camera input by the pilot ends this for the rest of the trip.

**Sound.** The first offer reads **Music and flight cues · Enable · Fly silent** (Settings' words). Engines sound only in the cockpit, so don't promise them. Second step: Autopilot's panel repeats the offer beside Engage, never after Fly silent.

## 2. Smallest version

1. The camera button and the new Frame icon.
2. Photograph on foot and during burns.
3. The three moments, in existing panels and lines.
4. Share, picture only.
5. The sound words, and short cues for landing, docking and a new star.

**Second:** the Autopilot camera, the repeated sound offer and Copy link.

**Leave out:** fill light at night, captions, a gallery, uploads, engine sound outside, and a new arrival view (depends on D08).

## 3. Where it goes

- `ui/glass.ts`, `ui/index.ts`, `ui/compact.css`: button and icons.
- `flight/photos.ts`: drop the three refusals, keep the PNG for sharing. `flight/photoPose.ts`, `flight/view.ts`: orbit the walker on foot, with the ground check to match.
- `render/fieldParty.ts`: hide site markers in photographs.
- `ui/photo.ts`: Share, following `saveLinks` in `diagnostics/results.ts`.
- `game/eventLog.ts` already adds one `landing` event per world, and port calls hold a `count`. Expose new ones through `journeyRecord.ts`, and check for a new star before recording the jump.
- `core/contracts/runtime.ts`: add `landing` and `dock` to the audio cue type. Also `audio/score.ts`, `audio/feedback.ts`.
- `flight/actions.ts`, `flight/arrival.ts`: the Autopilot camera, through the existing `framing`.

**Saves:** no new fields, versions or cloud changes. Records older than the event log can't prove a first landing, so they say "Landed · Moon".

## 4. What could go wrong

- **A falling ship.** Pause releases held controls. After a photograph during manual thrust near the ground, Close must leave the flight paused. DECISIONS: "Protect a ship that the engine holds up."
- **Hidden warnings.** A flight log message can replace a warning. Drop the new-star line when one is active.
- **A lost scan.** Pausing cancels it. Disable the button meanwhile.
- **Private names.** The cockpit display shows the name a pilot gave the target world (`instruments.ts`). AGENTS.md: "Exclude player and save data." Use the catalogue name in photographs. Links keep today's `spotLink` fields.
- **Share loses the picture.** Any visibility change discards the preview, and sharing can cause one. Keep a finished PNG until Retake or Close.
- **Autopilot camera.** An explicit frame overrides the landing camera, so use this for transfers only and release it on arrival. `arrival.ts` says "Never follow a moving target or steer": aim once per leg, as a cut, never mid-burn. In low orbit, aim near the world's edge, or cloud fills the screen.
- **Sound consent.** "Only an explicit sound choice in ordinary flight grants consent." Engage must never start it. The new-star cue must wait for the new flight's first frame or it is lost.
- **Open view.** Remeasure the 85% rule on phones. D12 also wants the warp row: agree on the layout first.

## 5. How to know that it worked

**Tests**
- Photograph on foot, aligning, burning, hovering and docked: ship state, fuel and Autopilot step are identical after Close.
- On foot, the camera orbits the astronaut and stays above ground.
- A named world never appears in a cockpit picture.
- First landing and docking appear once each, not after reload. A warning beats the new-star line.
- Share when absent, cancelled, or the page was hidden.
- The existing photograph, shutter, speaker and screen-fit tests. Keep "Sound off" as the speaker's title, which they look for.

**Check by eye:** plumes while paused, phone layouts, and Share on a real iPhone and Android phone.

**Watch a person:** do they find the camera without help after landing? Can they say what a friend will receive?

## 6. Whether to do it

**Yes, the smallest version: small to medium.** Most of the gain is a visible button, fewer refusals and better words. The Autopilot camera would improve more flights than Share, but it is **medium** and riskier, so build it alone. Build nothing beyond Share until players post pictures.
