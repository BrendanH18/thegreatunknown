# First flights before promotion

Use a preview that identifies the [candidate revision](HANDOFF.md). A session
on the previous public build cannot confirm these fixes. Use a fresh
browser profile, disposable flights and the test account environment. Leave
existing pilots' saves alone.

## With a new player

Give one prompt at a time. Let the player decide what to press. If they
need a hint, record the last action and the words on screen before helping.
Try a desktop keyboard and a phone held one-handed. Ask another player
to try the other orientation first.

| Say to the player | Watch for |
| --- | --- |
| “You’ve just opened this game. Take your first flight.” | Whether they find the guest option and start learning without an account. Where do they try to steer or scan? |
| “Before you fire the engine, tell me what you think will change.” | Can they point to the predicted rise, recognise the units and distinguish planning from execution? |
| “Stop the countdown. Take a moment to look around. Now finish the same manoeuvre.” | Can they abort, leave the preview and reopen it, avoid making a duplicate and tell that the burn succeeded? |
| “Take a break and come back to your flight.” | Whether they return to the right place, know what saved and can tell whether the engine is armed. |
| “Try a second flight from Earth. Keep your survey. Show me where you’d find it again.” | Whether they can explain Continue, Start over, the backup and the point at which a change saves. Let them cancel first. |
| “Approach the station. Tell me what the ship will do and what you still have to do.” | Recognition of automatic braking and manual capture. Can they refit and depart? |

On a second attempt, interrupt the lesson after collecting the sample or
adding the burn. Close the tab. Let the player find their way back without
telling them what to tap. Ask which single moment felt least trustworthy
and which words or pictures led them there.

## Real touch and audio

- Try a small phone in portrait, then rotate with Controls open. Check
  reach with a thumb, release a held input by switching apps and return
  with no unwanted steering. Try the same trip on a tablet.
- Start with sound off. Try **Fly silent**, reload and enable sound from
  the speaker. Check for a surprise start, clipping, missing feedback or
  lost control after headphones disconnect, screen lock and resume.
- Open a shared lunar approach. Pause and resume while hovering, settle,
  pause again, step outside and walk to the sample. Check the clearance,
  drift, camera and the on-foot position after a reload.
- On the matching preview, open `/?selftest` in the device browser. Use
  the built-in checks and choose local export. Record the build, browser,
  graphics back end and any interrupted or unavailable measurements.
  No installation, terminal or automatic upload is needed. On Mac the
  owner opens this page. Treat iPhone, iPad and Mac as separate results.

## Signed-in check in Dev

Use only the isolated Dev host with Clerk development and test storage.
Verify the matching revision first. Keep personal identifiers, passwords,
codes and credentials out of the notes and screenshots.

1. Make a disposable guest Earth survey. In Dev, complete registration as
   a new pilot and check the explanation of cloud saves. Transfer the guest
   flight, reload and check the survey. Sign out to verify the guest copy.
2. In another profile, finish the same pilot’s sign-in and resume. Check
   location, target, survey count, seed and the available backup. Sign out
   and confirm that the pilot's data disappear from the guest view.
3. On the two signed-in devices, make different changes while one is
   offline. Reconnect, cancel the conflict and check both copies. Reopen
   the choice, keep one and verify the other remains recoverable.
4. With another disposable pilot, start the tutorial without a transfer.
   Repeat the interruption and replay. If sign-in cannot complete, record
   the last screen, skip the dependent steps and mark this check open.

## Notes for each session

| Build and device | Prompt | First action and words used | First hesitation or surprise | Needed help | Result after reload |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

Mark each path **completed unaided**, **needed help**, **blocked** or
**untested**. Preserve the shortest reproduction and the player’s own
description of an unexpected outcome. Separate a mistaken instruction
from a lost input, a stale display or an actual change to the flight.
Treat unexplained progress loss, invisible critical controls or a missed
lesson result as reasons to hold promotion. Retest the same action after
any fix.
