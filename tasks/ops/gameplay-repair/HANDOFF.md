# Gameplay repairs · 28–29 December 2026 UTC

The [earlier review](../basic-play/HANDOFF.md) found five ways to lose a
first flight or lose confidence in the controls. This pass starts from
`28e6e9c2`. The [assignment list](../gameplay-repair.md) and
[Opus review log](../../../reviews/LOG.md#integrated-gameplay-reviews--opus-56-high)
record the work that followed. The [flight captures](EVIDENCE.md) show
what changed on screen. Earlier screenshots in individual handoffs
belong to the revisions identified there.

## Decision before promotion

**Ready for an observed playtest. Hold public promotion.** After 154
focused reviews and rechecks, Claude Opus 5.6 High
[approved the combined repairs](../../../reviews/LOG.md#final-gameplay-review--29-december-2026-utc)
at `a6812a95`. The tested production build is `c2f0ad66`. All eight
independent simulations of the Moon trip made it home. In 20 more
trials, a ship with an empty tank took a tow, docked and refuelled.
The reviewer also confirmed that an interrupted countdown kept its
rewards and could not fire on its own.

Start with a fresh profile on desktop and on a phone. Record time to
the first response to thrust separately from time spent reading. Then
use the [flight prompts](#what-to-watch-in-a-playtest) without hints.
Check a physical controller and Apple devices. In isolated Railway Dev,
use two test profiles to exercise sign-in, expiry, browser transfer,
an offline change and conflict recovery. Keep both originals until
the profiles agree on the chosen flight.

## What a pilot can do now

1. **Fly home and keep playing.** The [stock guest flight](G20/HANDOFF.md)
   surveyed Earth and the Moon, returned directly and bought a drive.
   The lead's repeat had 1,138.16 kg back at Earth. The pilot paid
   500 kg each way to Lalande 21185 and back to Sol, reached Meridian,
   docked and filled the tank. The [touch tutorial](G29/HANDOFF.md)
   led to a paid jump too. [Far Lantern](G13/HANDOFF.md) offers a
   fuel stop before returning. If a local station route is viable but
   unaffordable, [Station tow](G11/HANDOFF.md) can bring a dry ship to
   the approach. A ship that runs dry again within 1 km of the collar
   can [request 40 kg of emergency fuel](G21/HANDOFF.md). The pilot
   still needs to dock for a full tank.
2. **Keep a survey through a countdown.** Both the ordinary save and
   the interruption copy retain the [sample, four data, two resources
   and an unarmed 10 m/s plan](G02/HANDOFF.md). A reload cannot start the
   engine. Long waits offer a [coast rate](G06/HANDOFF.md) when safe.
   Saving still pauses in unsafe states, including firing. The
   [flight warning](G42/HANDOFF.md) distinguishes a paused save, rewards
   at risk and a write awaiting confirmation. After a restore,
   [load the restored flight](G10/HANDOFF.md) before playing on.
   On a [fresh phone profile](EVIDENCE.md#a-fresh-guest-on-a-phone),
   Continue playing identified the browser save and brought the
   guest back to Earth with the lesson completed.
   [Closing the tab during the lesson](EVIDENCE.md#closing-the-tab-during-the-first-countdown)
   kept the sample and the time remaining. The pilot had to approve
   ignition again.
3. **Read the lesson at your own pace.** [Credit](G01/HANDOFF.md)
   follows the manoeuvre actually flown. A delayed or edited first
   burn still raised the far side by 35.4 km. The pilot can skip the
   comparison, correct the plan or [retime a missed burn](G43/HANDOFF.md).
   On an eccentric replay, the high point matched the forecast to
   within one metre.
   On a custom plan, Hide tips keeps guidance armed. Abort stops it.
   See the [two taps](G111/HANDOFF.md), [Replay](G113/HANDOFF.md) and
   [portrait phone](G114/HANDOFF.md). The lesson and flight log now
   leave the cockpit instruments clear in the [measured views](EVIDENCE.md#guided-flight-without-a-lesson).
   A [distant start](EVIDENCE.md#guided-flight-without-a-lesson) needs the
   same space for the burn and the flight log without a lesson.
4. **Resume the chosen flight.** [Refresh](G05/HANDOFF.md) remembers
   the chosen start before the first verified save. [Sign-in](G35/HANDOFF.md)
   preserves explicit choices. The [device and account prompts](G07/HANDOFF.md)
   explain stale, slow and offline copies. A [clock correction](G19/HANDOFF.md)
   can trigger a choice. Browser flights can be [transferred separately](G18/HANDOFF.md).
   Pilots can [keep the current save](G08/HANDOFF.md) and settle an
   interruption. A [duplicate import](G17/HANDOFF.md) preserves the backup.
   Leaving a [shared location](G69/HANDOFF.md) for a saved flight also
   changes what refresh opens.
5. **Recover control without a keyboard.** [Stop rotation and heading
   holds](G04/HANDOFF.md) work on touch and simulated standard pads.
   Framing a target keeps steering available. Escape returns input
   from the tray. The [on-foot shortcut](G09/HANDOFF.md) uses the
   visible sample action, Rate describes a climb and [Pause](G72/HANDOFF.md)
   works during a brisk walk. [Impact cues](G105/HANDOFF.md) stay visible
   with the landing controls open. A refused assist preserves braking.
   A request for thrust on an empty tank now triggers a [warning](G81/HANDOFF.md)
   even though the engine delivers no thrust.
   [Pause and Disengage](G123/HANDOFF.md) have separate touch targets
   even with the tutorial, landing deck and steering keys open.

## Following the landing controls

### Choosing an approach

[Approach](G124/HANDOFF.md) checks the fuel needed for braking, hover
and return to orbit before it takes the controls. On the [stock Moon
flight](EVIDENCE.md#fuel-for-the-first-lunar-descent) this saved the
pilot two futile burns. A short phone now shows both [Auto choices](G125/HANDOFF.md)
as soon as the pilot asks for them. At the start of the tutorial,
the deck explains [both refusals over water](EVIDENCE.md#when-a-command-is-refused).

A long orbital check [slows the coast](G132/HANDOFF.md) and
a [second tap](EVIDENCE.md#returning-to-a-lunar-flight) no longer
switches the pilot into Manual when the keys change places.
[Night and Mark](G135/HANDOFF.md) leave the check running.
[X and Cut](EVIDENCE.md#cut-while-approach-checks-fuel) withdraw it
even before the computer takes control.

### Braking and touchdown

At low hover a pilot can
[move off rough ground and land](EVIDENCE.md#from-time-warp-to-touchdown).
The [site check](EVIDENCE.md#how-to-land-on-a-slope) allows for
movement as the pads settle. Zero rates and climb if the terrain
rises underneath the ship. When a chosen descent risks running dry,
the [fuel warning](EVIDENCE.md#time-to-act-on-a-fuel-warning) can
point to Auto → Approach while there's still room to brake.

Under external guidance the deck identifies the computer and
[Manual hands control back at zero thrust](EVIDENCE.md#who-has-the-controls).
The [final approach](G144/HANDOFF.md) budgets time to change modes,
[finish at 0.5 m/s](G145/HANDOFF.md) and [stop sideways drift](G149/HANDOFF.md).
On a [short phone](EVIDENCE.md#a-low-fuel-moon-landing-at-320--480)
the pilot landed, saved, scanned and collected dust with just 12 kg
showing on the gauge. The [last few seconds of a sideways flight](G150/HANDOFF.md)
can call for Settle while the pilot is still slowing down.

### A survey with little fuel left

The [mission](G147/HANDOFF.md) names a reachable action on the ground
even when the tank is empty. At a [site below mean height](G151/HANDOFF.md)
it can guide a short climb to scanner range. A ship without fuel for
orbit may still be able to [reach Service or a jump](G152/HANDOFF.md).
The [touch departure from Mars](EVIDENCE.md#leaving-mars-after-the-first-survey)
now prices a drive the pilot can buy before launch. In the
[simulation](G156/HANDOFF.md) the pilot paid both fares, returned to
Earth and scanned again. At a [dry landing](lead/landing/dry-report.png)
the ship can still file the report after a reload.

### Crossing steep ground

At 8 m in air
the [reserve warning](G157/HANDOFF.md) allows for changing modes
and keeps the low fuel cue over rough ground. On [Io](EVIDENCE.md#when-adding-fuel-changed-the-instruction),
stopping and moving sideways worked even when the pilot took
[four seconds to react](G177/HANDOFF.md). Adding fuel no longer
redirected the pilot into a costly climb. Two other approaches
at that delay still ran dry. The [stop instruction](EVIDENCE.md#when-to-stop-moving-sideways)
now follows the terrain through a slow sideways move. The pilot
needs to act promptly when a clear patch appears. After stopping,
the [next control on a phone](EVIDENCE.md#stopping-over-rough-or-clear-ground)
depends on the site. Adjust East or North to move off a slope.
Choose Settle on clear ground. During a slow climb the deck gives
a target speed and names the height to return to hover.

## Other routes and recovery

- The [shared Moon flight](EVIDENCE.md#past-far-lantern-and-back-to-orbit)
  warns before a lowering burn would take the ship through Far Lantern.
  The check considers [sideways drift](G133/HANDOFF.md), including a
  turn back into the lane after moving clear. If the safety fender
  interrupts Move clear, the deck tells the pilot to choose it again.
  Following the instruction, the pilot landed, launched and flew back
  to orbit. With the landing controls open, [Pause](G129/HANDOFF.md)
  now distinguishes a guided approach from a real loss of thrust.
  The [braking forecast](G134/HANDOFF.md) checks the remaining fuel,
  including a tank that still has enough to hover briefly.

- The [Jupiter to Saturn trip](G26/HANDOFF.md) used Stormwatch's
  high-orbit lift, reached Shepherd and filed its report. On the way
  to [Callisto or Ganymede](G116/HANDOFF.md), pilots who lack fuel
  to depart low Jupiter orbit can also get directions to that lift.
  Its confirmation now points to **Autopilot → Fly to…**. All 57
  station panel cases passed across Chromium, Firefox and WebKit.
- [Docking changes the departure orbit](G118/HANDOFF.md). A pilot
  near Saturn sees a warning if a full ship at Shepherd could still
  fall short, as at Hyperion. The [opposite case](G119/HANDOFF.md)
  matters too. In 16 of 210 starts, a full tank fell short where
  the ship was, yet a fresh quote at Shepherd was viable. The
  [pilot now sees the route](EVIDENCE.md#a-different-departure-from-saturn)
  to that berth. A pilot [already near Shepherd](EVIDENCE.md#just-clear-of-shepherd)
  can wait for a better departure window after moving clear. A quote
  can still use the whole tank.
- In the [Callisto test](G115/HANDOFF.md), the ship needed 92 m/s
  to correct its course. When the pilot could afford the correction,
  the planner showed a capture estimate of 755 m/s. The refusal now
  names the manoeuvre it priced.
- The [Venus route](G103/HANDOFF.md) can depend on trading before a survey.
  On a distant start, a [low pass](G109/HANDOFF.md) can leave enough
  fuel for the jump back when circularising would spend the fare.
- The quote checks the approach before it recommends a [refill](G107/HANDOFF.md).
  A [fast solar approach](G112/HANDOFF.md) can require spending an
  onward fare on braking. Exploration asks for consent when the
  estimate falls below a fare. The pilot can still choose a risky trip.
- [Earth Return](G14/HANDOFF.md) asks for **Start Earth Exploration**
  when a pilot leaves Sandbox to start a fresh orbit.
  The first decision holds the descent while the pilot reads. The
  estimate after Wait depends on the flight. Known campaign tags can
  be removed through [Open clean link](G15/HANDOFF.md). Unrecognised
  fields do not become launch instructions.

### After a partial survey burn

If you abort a survey turn, watch Drift as the ship falls back.
Above 75 m/s, open Landing → Rate and choose Zero rates. On a
short phone, open Modes to find Rate. If you started Rate too
high, follow the Cut cue to coast down to 4.5 km first.

The world can turn far enough for the second reading while Rate is
holding height. If **Scan at 1×** appears, take the reading. A
heading command during the hold explains why it cannot take over.
Closing the controls keeps [the drift goal or the route back to Cut](EVIDENCE.md#drift-and-a-clear-orbit)
on screen. If you have changed targets, select the survey moon again.
Check the throttle before leaving the ship hovering. Even **<1%**
uses fuel. See [the phone replay in both engines](EVIDENCE.md#waiting-for-the-second-bearing-in-rate).

Drift can rise at first. Use Pace 4× and wait for the Auto →
Approach cue. Very late stops on Enceladus and Mimas took about
20 minutes of real time even at that pace. Once Approach takes
over, Pace can go up to 16×. Check the site at hover and Settle
over clear ground. If the turn puts the ship into a clear orbit,
the panel tells you to Cut to keep the orbit. Close the panel
and scan at 1× once the two bearings are far enough apart.

See [the control changes](G192/HANDOFF.md), [the handover margin](G193/HANDOFF.md),
[the phone flight](G194/HANDOFF.md) and [the final cues](EVIDENCE.md#braking-after-an-interrupted-survey-turn).
When [Rate lets gravity slow a climb](EVIDENCE.md#coasting-under-rate-control),
the engine reads 0% and the survey instruction stays visible. Thrust
takes manual control. Leave Rate engaged to keep braking automatically.

### While coasting after a turn

Keep the [forecast in view](EVIDENCE.md#taking-the-second-reading-with-the-engine-off)
to see when to return to 1×, target the survey world or scan. Even a
ship out of fuel can take a reading. Filing the report earns merit
but leaves the orbit unchanged. If time slows near the surface,
check drift and altitude before choosing Approach. The pilot still
has to brake and land.

On Level the ship can slowly climb as the tank empties. Follow the
[first fuel prompt](EVIDENCE.md#choosing-approach-before-the-ship-climbs-out-of-range)
while Approach is available. If the rise would carry the ship above
5 km, look for Cut and watch the height as the ship starts to fall.
Approach can take over again within range if there is room to stop.
A fast return needs braking first. On a [320 × 480 phone layout](EVIDENCE.md#flying-the-climb-by-touch)
all four Mercury flights landed intact, including two that used Cut
after missing the first prompt. **At full thrust, cut immediately when
prompted.** In one Moon flight even two seconds was too long.

## What interruption testing established

On Linux WebKit, reloading in the same action as Collect could lose
the sample. [G186](G186/HANDOFF.md) moved the recovery write ahead of
the archive read and protected a newer edit in another tab.
[G187](G187/HANDOFF.md) reproduced the loss three times with a busy
archive. The corrected build kept the reward and a disarmed burn
in Chromium, Chrome and WebKit. These were browser reloads with
available storage. A killed process can still lose an unfinished write.

[G189](G189/HANDOFF.md) forced an overlapping write to fail. The
next attempt now checks the last copy that actually reached storage.
Another tab can still claim the slot. [G190](G190/HANDOFF.md) found a
second loss in Chromium when the pilot collected and immediately
reloaded at the survey save notification. The warning had disappeared
too early. It now stays up until cleanup finishes. All nine repeats
kept both rewards and restored the burn disarmed. Wait for the
warning to clear after each new reward.

[G191](G191/HANDOFF.md) found two ways for a save notification to
arrive early. The test now waits for the survey write before it
listens. The game also finishes retiring that survey's recovery copy
when the pilot changes time warp during the save. Later edits remain
pending. If storage fails during cleanup, the verified survey survives.
A following sample may still need to check who owns the older copy.
The same can happen when a tab has a newer interruption stored or
queued, or storage fills while refreshing a copy during cleanup.
Wait for the warning on the **new reward** to clear before reloading.
The [short phone captures](EVIDENCE.md#collecting-before-accepting-the-lesson)
show how to check this before starting the lesson and after changing
target.

The [replacement test](G93/HANDOFF.md) and [occupied recovery slot](G106/HANDOFF.md)
exercise the moment IndexedDB commits and the game has yet to see the
result. A second flight's protected copy stays intact. The same check
with a simulated account and no network kept Mars locally and the Moon
in the cloud. On reconnect Mars synced once. Only a replacement moved
the earlier Moon save to backup.

Two runs of the ordinary offline test reloaded 32.8 and 33.69 seconds
into flight. A scheduled 30-second coast save was still finishing, so
the game reported recovery. The test now proves the edit saved with
menus closed before pausing for the ordinary reload. Four ordinary
repeats and three combined cases passed. The separate interruption
test still requires the real transaction completion marker. OP56
replayed 3,155 unpaused and 605 paused timings in simulation. All kept
Mars, including 342 recoveries. A browser can still be killed before it
writes an action, particularly when the interruption slot is occupied.

The [two-tab jump check](G117/HANDOFF.md) exposed another timing issue.
If the original flight kept coasting, its 30-second autosave could make
it newer than the interruption in the second tab. The test now pauses
that flight in Flights and verifies the order before the jump. OP60
also checked 716 simulated schedules. The original saves retained the
other flight's interruption in every case.

The [slow archive reproduction](G142/HANDOFF.md) showed that a single
failed check could prevent an interruption copy for the rest of a
flight. [Repeated slow opens](G148/HANDOFF.md) now have a second check
in parallel with the writer. When both checks are slow, the arrival
can still survive a reload before the normal receipt. A different
flight's interruption retains its slot. A storage failure that
prevents both writes still risks progress. The pilot now sees a
warning if recovery is unavailable and verification is still pending.

During a [cloud retry](G146/HANDOFF.md), a device flight can finish
opening before the service responds. The offline message stays up
until the server responds. A successful list starts the checking
message. An upload must still finish before the pilot sees that
the cloud copy is current.

The [sound test](G143/HANDOFF.md) checks that the lesson is waiting
behind the landing panel, closes the panel and uses the real Skip
control. The silent flight waits for a verified Earth save before
checking Continue. Leaving during a pending write can offer Recover.

## What was checked on the combined build

The [run list](lead/checks.csv) covers 63 batches. Sixty started at
`c2f0ad663dc7`. Three landing and input batches used the corrected
tests at `eaf9efbc`. Both revisions contain the same game. Each
sandbox checked its clean checkout against the expected revision
and verified the same 109 production files before starting.
To reproduce the file check on that build, use
`find dist -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum`.
The result was `9fbc3cb2d52b8b1f1e18fb44c59b8704a5a21b8d8e192e18ff2eb8c4a5660c17`.

A second build in the original checkout and a clean build from
a Git archive of `c2f0ad66` both reproduced that result. The
archive used Node 24.22.1, pnpm 10.34.5 and Vite 8.4.2 on Linux
with the original commit in `RAILWAY_GIT_COMMIT_SHA`. Keep
`node_modules` in the checkout. Linking that directory from a
different checkout changed the generated chunk names. Restoring
the same dependencies inside the archive gave the matching build.
The game embeds its source revision, so a build at a later commit
can have a different digest even after a documentation change.

The browser tests include both the actual production build and focused
development scenarios that can place the ship in difficult states.

- Formatting, lint, type checks, bundling, local HTTPS, shipped data and
  notice checks passed. The full unit run passed 3,454 tests. It skipped
  the database deletion race. That test ran with disposable PostgreSQL
  16, where all 50 selected tests passed. The two totals overlap.
- All 484 production scenarios passed in Chromium. Chrome passed
  471 and skipped 13. Linux WebKit passed 468 and skipped 16. That
  adds up to 1,423 passes and 29 skips. Another 64 focused test
  groups recorded 614 passes and 13 skips. Every skipped title
  passed in another configuration.
  Eight HTTP checks also passed. The browser totals count runs, including
  repeated scenarios on different engines.
- The [display measurements](lead/final-views.csv) cover 423 matched
  views in Chromium and Linux WebKit across 26 screen sizes. All 802
  frames with the steering tray closed kept the HUD below 15% of
  the view. The highest reading was 14.96%. The 44 open-tray frames
  used up to 35.385%. All 16 steering keys were present and the HUD
  covered zero pixels in the cockpit instrument area. The overlap
  column reports only those open-tray tests. These checks cannot
  establish whether a new pilot can read the labels while steering.
- Of the [25 cold launches](lead/startup.csv), 19 reached flight in
  six seconds. The other six were all first runs on a sandbox in
  Linux WebKit or Firefox. None transferred 4 MB or more by the time
  the pilot could fly. See the [comparison with the previous build](EVIDENCE.md#from-the-guest-briefing-to-a-responsive-ship).
  Native performance is still open. Vite warns about the boot,
  rendering and Rapier chunks over 500 kB.

### Failed runs and repeats

Three Linux WebKit runs stopped with a segmentation fault while
creating a new browser context, before opening the affected page.
The complete affected groups passed on fresh sandboxes. The run list
retains the earlier sandbox IDs. This does not establish a cause.

The first landing and input runs caught two obsolete test assumptions.
The manual takeover case omitted the orbit supplied in flight. The
other case expected a clear forecast on a climb where three seconds of
full power could leave too little fuel to land. One WebKit setup also
timed out. All three groups passed with the corrected tests. Another
[234 panel checks](EVIDENCE.md#flying-the-climb-by-touch) at
`2623baba` checked the exact Cut instruction and the quiet climbs.
Those 234 extra checks are outside the totals above.

Seven other sandboxes failed the file check before running tests.
Their inherited build directories contained 42 extra files. The lead
unpacked the verified bundle into an empty location and rechecked
the inventory before using it.

The [file index](coverage.csv) maps changes since `28e6e9c2` to
[Opus reviews](../../../reviews/LOG.md#integrated-gameplay-reviews--opus-56-high).
For each of the 269 files under public, src, tests and tools, the
matching column names focused reviews whose checkout contained the
same file contents. A matching version establishes which build was
available for a review. Consult each verdict for the paths actually
exercised and the limits of the evidence.

## What to watch in a playtest

Use the [session plan](../flight-polish/PLAYTEST.md) with a preview of
this revision. Give the player the prompt alone. Keep the other column
for the observer.

| Prompt | What would hold up promotion |
| --- | --- |
| “Take your time reading the burn plan. Try the burn when you're ready.” | They have to restart a lesson after a delay or cannot tell whether the engine is armed. |
| “Collect a sample while waiting for the burn. Come back to the flight.” | A confirmed save loses the sample, opens another start or ignites without another command. |
| “Turn off the sound without stopping your flight. Now stop the burn.” | A sound control interrupts guidance, or the player cannot reach Abort, Disengage or Pause. Repeat after rotating the phone. |
| “Get home from the Moon and set out again.” | They have no way to judge the fuel cost, obtain service or recover a usable flight. |

## Limits before promotion

- Station tows are available only in Sol and require a viable local
  approach. Running dry elsewhere can mean going back to a checkpoint.
  Outcomes vary with departure, engine, orbit and fuel. Near a fare
  boundary the estimate can request consent even if the ship will keep
  the fare. Reopening a transfer can change the estimate. The dust
  guide declines some manually possible passes on short or circular
  orbits. An eccentric Jupiter orbit crossing Io's band can omit a
  useful lift suggestion.
  From a refusal alone the game cannot tell whether the ship is already
  approaching a moon.
- The pilot can take time to read, but guidance still needs time to
  turn the ship. With about 14 seconds or less left in the reviewer's
  trials, Execute could miss ignition. The engine stayed off and the
  lesson explained how to [retime the burn](G43/HANDOFF.md).
- The station caution estimates the crossing at departure. It cannot
  predict a later encounter. The [descent estimate](G128/HANDOFF.md)
  checks the braking leg, a hover and a best-case climb. A long wait,
  a different site, manual flight or extra time hovering can still
  exhaust the tank.
- The landing reserve covers a local approach. A long powered climb
  can leave the layer where it applies. In Opus's simulations some
  Manual climbs drifted beyond 0.5 m/s and some heavy Level climbs
  continued past 10 km without actionable fuel advice. Monitor fuel
  during ascent. A missed warning on the return can still be fatal.
- Confirming Abandon ends the survey's warp protection. Check the
  orbit before accelerating again. After filing, Zero rates can take
  several simulated minutes to remove sideways drift.
- Saving cannot replace a damaged oversized backup safely. Preserve
  the file and resolve the warning. Storage failure, unsafe flight
  and an occupied interruption slot can all prevent a new checkpoint.
- On the smallest phones, the [open steering keys](EVIDENCE.md#steering-with-a-burn-armed)
  take up the side panels. At 320 × 480, Pe, heat and Δv move between
  the keys, which retain 44 px touch targets. Closing Controls restores
  the panel. [Pause](EVIDENCE.md#pausing-with-the-steering-keys-open)
  keeps the ignition countdown and the last control message clear.
  Check readability with a real pilot's thumbs on the glass.
- Three supporting feet take time on uneven ground. A rare [diagonal
  landing](EVIDENCE.md#a-landing-that-never-finished-on-mars) took a
  minute on Mars and one took 203 simulated seconds on Deimos. Pace
  can speed up the wait. The ship still needs to settle before saving.
- The controlled runs used isolated Boat profiles, software rendering,
  emulated touch, simulated controller input and test accounts. Linux
  WebKit does not establish native Safari behaviour. Live account sync,
  physical controller input, Apple hardware and an uncoached first
  flight remain [release checks](../flight-polish/PLAYTEST.md).
  Use a preview of the reviewed revision for those checks. The
  [earlier Dev attempt](../flight-polish/HANDOFF.md#remaining-evidence)
  stopped at **Verifying your request** on a different deployment.
  This pass did not publish the game or verify a live sign-in.

## Registration follow-up

On `96140d68`, Chromium showed that signing up dropped the requested
galaxy and that a Sandbox welcome link opened Exploration. On
`0839df1d` the briefing offers the requested start. Only the pilot's
final choice launches a flight. A transferred Earth save still takes
precedence when the pilot selects **Continue playing**.

The lead used `bx_xmkwn5x9` and the Clerk fixture. All four direct
registration probes passed in Chromium, including seed zero, Sandbox,
a private seed and an unrelated parameter. Changing the selection then
requested seed 83 in each case. Type checks, formatting and lint passed
for the code. The focused unit run passed 57 tests and skipped the
database-only case. Live sign-in remains a Dev check.

All seven account scenarios passed on Chromium, Chrome and Linux
WebKit. One WebKit process crashed creating a browser context before
the signup test ran. Three consecutive repeats of signup and transfer
on the same build passed all six cases. These checks complete the
[independent review](../../../reviews/LOG.md#registration-follow-up--29-december-2026-utc).

## Browser checks after registration

On `8ca7aaf0`, [Chrome](https://github.com/BrendanH18/thegreatunknown/actions/runs/52611896762/job/162804298295)
saved the active Sandbox coast a second time while the pilot opened
Saved flights. The pilot chose the earlier Earth checkpoint 644 ms
later. A Boat replay that let the coast save again reproduced the
comparison against revision 1. The test now records Sandbox after the
menu has finished saving. It checks the Mars target, the relative save
dates and the complete stored records through both reloads. The first
Earth edit must still leave Sandbox untouched.

The [Moon excursion](https://github.com/BrendanH18/thegreatunknown/actions/runs/52611896762/job/162804298322)
had three seconds left for the hover check. The two-device transfer
ran out of time opening the original guest archive. The
[third Chromium group](https://github.com/BrendanH18/thegreatunknown/actions/runs/52611896762/job/162804298320)
reported a failed controller test and reached the job limit before
uploading the trace. The exact controller failure was unavailable.

At `1877755c` three journeys have more time for software rendering.
The transfer uses the same low graphics preset as the other save tests.
The 35-minute job limit, individual assertions and zero retries stay
in place. On Boat `bx_9v4svrxa`, Playwright listed the same 484 cases
once each on Chromium, Chrome and WebKit across five groups of 141,
102, 63, 57 and 121. The 13 workflow tests, three TypeScript checks,
formatting and lint passed.

All ten focused runs passed on Boat. Chromium (`bx_fpghygp2`) passed
the excursion, checkpoint and controller tests. Chrome (`bx_6zdxr4u9`)
passed the transfer and checkpoint tests, plus the separate replay that
waited for Sandbox to advance from revision 1 to 2. Linux WebKit
(`bx_9v4svrxa`) passed all four journeys. The
[independent review](../../../reviews/LOG.md#browser-checks--29-december-2026-utc)
also checked that the workflow still requires every group to pass.

## Shared flights on two devices

On `3726750b`, the [Chromium trace](https://github.com/BrendanH18/thegreatunknown/actions/runs/52620076883/job/162832062878)
showed the phone uploading Earth eight seconds before the desktop
saved Sandbox. Both writes succeeded. The desktop correctly reported
an available Earth save before the test reached the Sandbox conflict.
At `6945caac` the phone returns to the homepage before the desktop
begins. Two Chromium runs passed on `bx_kayu9fw6`.

On `bx_s4n8nsqm`, a temporary 35-second pause during desktop setup
reproduced the extra Earth save with the old sequence. With the same
pause the new sequence passed the conflict, cancellation, reload,
restore and backup checks. The cloud record stayed unchanged.
The committed test has no added delay.

In the [last Chromium group](https://github.com/BrendanH18/thegreatunknown/actions/runs/52620076883/job/162832063022)
the seventh rejected link opened 170 seconds into a 180-second test.
At `901cb776` this one journey has five minutes to check all seven
links, the local and cloud records and the absence of writes.
Both Chromium repeats passed on `bx_s4n8nsqm`. Chrome and Linux
WebKit also passed on `bx_kayu9fw6`.

The [WebKit signup check](https://github.com/BrendanH18/thegreatunknown/actions/runs/52620076883/job/162832063105)
clicked the expected link but received no response before teardown.
Six unchanged runs passed on `bx_djr6p4bf`. The cause of the stalled
navigation remains unknown.

On `bx_kayu9fw6` the five group lists matched all 484 tests once
each in Chromium, Chrome and WebKit. The groups now contain 141,
102, 63, 68 and 110 cases. Eleven moved from the last group to the
fourth. All tests still run without retries.
The 13 workflow tests, three TypeScript checks, lint and formatting
passed on the same tree as `901cb776`.

The last Chromium job took 34.5 minutes including setup. At
`d5135ef7` the end-to-end jobs have a 45-minute limit to leave time
for traces on slow runners. The 13 workflow tests and formatting
passed again. Listing the updated contributor example returned all 63
tests in Chrome's third group. See the
[independent reviews](../../../reviews/LOG.md#shared-flight-checks--29-december-2026-utc).
