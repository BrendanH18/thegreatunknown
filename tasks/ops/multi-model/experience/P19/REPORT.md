# P19 · What both rounds missed

"Source" means I read the code.

## 1. Answer

Both rounds studied pilots who stay. Nobody closed the tab at the dullest moment, arrived from a social post, or saw the homepage with accounts on. Agents read every line, sit through every countdown and can't judge sound, motion or a thumb. Close the three gaps below before promotion.

## 2. Three worth doing now

**1. Leaving during a burn, then coming back.** *Very likely to matter. An agent can test it.*
- Saving pauses during Autopilot's long 1× burns. O2's last save was seven real minutes old with the Moon burn still running (`O2/70-safe-save.jpg`, B24). At normal speed that countdown and burn take about five minutes.
- By the source, closing the tab returns the pilot to that save with Autopilot off. Only a reload explains why (`autopilotReload.ts`).
- *Test, 15 minutes:* fresh guest, Engage for the Moon, close the tab two minutes into the burn, reopen from the homepage. Repeat during the lesson countdown and a landing.

**2. Arriving from a post.** *Very likely. An agent can test the links, a person the rest.*
- Operators saw one gold **Play now** (`O2/01-play-now.jpg`). With accounts on, **Get started** (registration) comes first and **Play as guest** second (source: `host.ts`, `home-session.js`).
- A location link with `fbclid` or `utm_source` opens a fallback flight and "Extra tags on this link". An unknown tag, such as `ref`, gets "Location unavailable" and no clean link (source: `spot.ts`). The draft omits this.
- *Agent, 10 minutes:* open README's Moon, Saturn and black hole links with `fbclid`, `utm_source`, `igsh` and `ref`.
- *Person, 10 minutes:* post the homepage and a Moon link privately in two apps. Tap both on a phone. Try guest play, then Google sign-in, in the app's own browser. I'd expect sign-in trouble there.

**3. One real phone and one real computer, with sound on.** *Very likely. Only a person can do it.*
- *Test, 20 minutes each:* play the lesson. On the phone, turn it while Orbit is open, switch apps for a minute, then land on the Moon by thumb. On the computer, **Enable** sound and fly the Moon departure. Note the first moment of boredom.

## 3. Seen, then forgotten

- **Rotation broke in WebKit.** Half the page stayed white and the cockpit was cut off (`O3/44`, `45`, rows 38–39). It may be the emulator. P14 would delay phone promotion if a real iPhone does it. Not in the draft.
- **Burns run into the station.** Two pilots lost a burn to "Station contact · Thrust off" (`O10/56`, `O2-checks/14`). The second had used **Move clear** and read "Clear of arrays". *Test, 5 minutes:* undock, Move clear, Match plane.
- **Falling through air can't be sped up.** Mars took about 15 minutes at 1× (O1-ground rows 11–17), Earth about 6½ (O7). D05 leaves descents out.
- **"300 K · Earth proxy"** shows on Pluto, Triton, Titan and Io (O10 rows 60b–60h). It is the ship's temperature, but Pluto's scan says 38 K. It looks like an error.
- **Gamepad.** README promises it. A pad alone can't finish the lesson (D02, source). No journey used one.
- **Tapping Proxima Centauri selected Toliman**, which can't be visited (`O5/42`, `43`).
- **The draft is out of date.** An upgraded ship scanned Phobos and Deimos, +4 data each (O2-checks P15, D07). Far Lantern's free tow works after the Moon course's last burn (L05–L10).

## 4. The rest

| Gap | Matters | Who | Shortest test |
| --- | --- | --- | --- |
| Older saves on this build | Likely | Agent | Load one public-build export per slot |
| Desktop Firefox, Safari | Likely | Agent, then person | Lesson, Moon landing |
| Sign-up, sync, second device | Likely | Person, in Dev | PLAYTEST.md's steps |
| Installed app, lost connection | Possible | Agent | Go offline, scan, reopen |
| Screen reader, colour blindness | Possible | Person | Lesson |
| Younger players, weak English | Possible | Person | Lesson, unaided |
| Pulsar, nebula, **Reroll** | Unlikely | Agent | Open each |
