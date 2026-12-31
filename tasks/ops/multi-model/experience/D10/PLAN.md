# D10 · Coming back

"Source" means read in code. Nothing was run.

## 1. What the player sees

**Homepage, guest.** Under **Continue playing**, desktop and phone:

> Earth orbit · 1 world surveyed · Saved Dec 24, 2026 at 15:53
> Guest saves stay in this browser.

- Several flights: the newest, which Continue opens. Tied, missing or future dates: second line only.
- With an interruption copy, start with "Last full save ·". Continue may open something newer.
- No scripts, no storage or a first visit: unchanged.
- Signed in: keep "Cloud saves sync while signed in." This device may be behind the cloud, and the page can’t ask the server.

**Back in flight.** If the save is over 30 minutes old, undated or cut short, a small card replaces "Saved flight resumed". It sits under the mission line, full width on a phone, takes no focus and goes on the first control input.

> **Welcome back** · Saved Dec 24, 2026 at 15:53
> Two bearings · 1 of 2 done · +3 merit
> Next: Coast · 27.9° of 45°
> **Missions**  **Fly on**

- No mission: place and worlds surveyed, then the current objective.
- The flight runs at 1× as now. A save on a landing approach opens paused, with **Resume**.
- After a week only the date differs.
- The mission line becomes a button that opens Missions.

**Closed mid-manoeuvre.** The card adds one of:

- "You left during a burn. This is your last save, from before it."
- "You left during “Fly to Moon”. This is your last save. Autopilot is off."

**Phone in a pocket.** Away 10 seconds or more, page still alive:

> **Paused while you were away** · Engines at 100%
> **Resume**

Engine text only above 0%. Autopilot stays engaged and continues on Resume. If the phone closed the page, the card above appears.

**New device, guest.** The briefing gets a quiet third button, **Bring a saved flight**. After choosing a file:

> Exploration · Earth · In flight near Earth · 1 world surveyed
> thegreatunknown-sol-2026-12-31-1551.json
> **Fly this flight**  **Cancel**

It loads directly.

**Accounts, told to guests** (only where accounts are on):

| When | Words |
| --- | --- |
| Briefing | "Your flight saves automatically in this browser. To play it on other devices, create an account at any time." |
| Homepage, returning guest | **Create an account** replaces **Get started** |
| Once, under the first filed report | "This flight is only in this browser. With an account you can transfer it and play anywhere." **Create an account** · **Not now** |

Never in flight. P10's "Save to an account" promises too much: nothing moves until the pilot chooses **Transfer browser flights**.

## 2. Smallest version

1. Pause after 10 seconds away.
2. The guest's homepage line.
3. The card: mission, next step, date.
4. Account words in the briefing and on the homepage button.

Next: mid-manoeuvre lines, import, the report offer. Leave out: a homepage line for pilots, reminders.

## 3. Where it goes

- **Pause:** a `visibilitychange` listener in `activate()`, `src/flight/play.ts`, calls `actions.pause(true)` on return, before the next step. Measure with `Date.now()`; other clocks may stop in sleep. Skip if paused or ended.
- **Homepage line:** add `previewFlight`'s result to the small `['saved-at', mode]` row, through `stamp()` in `archiveStorage.ts` and its callers in `archive.ts`. It commits with the save. `public/home-session.js` reads three such rows, never a flight or the interruption copy.
- **Old saves:** no version change. The row is outside flights, exports and the cloud. Old rows show only the date until the next save.
- **Card:** new `src/ui/welcomeBack.ts`, opened from `adopt()` in `journeyPanels.ts`, using `missionPlans`, `missionHint` and `saveDescription`.
- **Mid-manoeuvre:** `takeTrip` works only on a reload, so closing the tab loses the notice (source). When the page hides, store pilot, mode, seed, revision and title locally. Clear it on return. Show it only if all match.
- **Import:** `briefGuest` and `briefing.ts` load `createPlayer().fromFile` on demand, then enter as an ordinary resume.
- **File date:** in the file name, set by `download()`. `decode()` accepts only `header` and `record`, so older builds would refuse a date inside.

## 4. What could go wrong

- **Promise to amend.** INTERFACES: "Both homepages check only guest slot keys when there is no selected account." Update the privacy page too.
- **AGENTS.md:** "both launch groups lead with **Get started**". The owner should confirm the returning guest's label.
- **Kept:** "Omit discovery names from the index", "Leave undated backups undated". Autopilot never restarts after a load.
- **Wrong words are worse than none.** Another tab or an interruption can change what Continue opens.
- A pause ends a scan, as now.
- **Safety improves.** O3 returned to a climb at 100% throttle (row 64). Guided burns don't save midway (source), so a closed page returns to the last safe save.
- **Safari may delete a guest's flight** after [seven days of Safari use without a visit](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/). Home Screen apps keep their own count. No recap can help then. Say so in Import & restore and the privacy page. Untested on a device.

## 5. How to know that it worked

- **Homepage** (`notices.spec.ts`): newest, tie, future date, interruption, old row, blocked storage, pilot selected, no requests.
- **Pause:** 9 and 11 seconds away during a burn, Autopilot, landing, walk and docking. Same fuel and state on return.
- **Card:** each mission, none, approach, 200% text, both phone orientations.
- **Import:** three modes, a damaged file, a second tab saving first.
- **People:** stop mid-mission and return days later. Can they name the next step within 10 seconds? Lock a real iPhone mid-burn for a minute, then an hour.

## 6. Whether to do it

Yes, the smallest version. Pausing is the best value. The homepage line is cheap because the date row exists. The card is only as good as the next step it names, so build it with or after D06. Import can wait.
