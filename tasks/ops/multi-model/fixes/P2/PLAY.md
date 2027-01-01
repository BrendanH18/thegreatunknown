# P2 · Phone guest

Played the combined Boat preview in Playwright 1.66 Chromium with emulated
touch at 390 × 844 and 844 × 390. No clock changes, save edits or game calls.
Used 0.5× render scale for the longer Moon and landscape runs.

1. Added `fbclid` and `utm_source=facebook` to Saturn and the 15°, 112° Moon
   approach. Fired twice at Saturn. At **Fly here?** on the Moon, tried
   **Review saved flight**, then a separate direct visit to `/play`.
   Accepted the Moon preview next and hovered at 25 m with Pace 4×.
2. While hovering, flew separate guests. **Fly on my own** said “Scan Earth”.
   Held **Thrust** in portrait without changing heading or target. Released
   two seconds after “Leaving Earth · Cut engine” (5,805 → 5,739 kg).
   Chose **Flights → Space stations → Quote transfer → Confirm tow**,
   **Guided approach**, **Capture**, **Service ship**. Tried tagged links again.
3. In landscape reloaded under thrust, scanned Earth and collected dust.
   Followed “Target the Moon”. Held thrust through the warning to empty.
   Followed **Flights → New & saved flights → More → Earlier checkpoint**.
   Cancelled, tried Meridian's refusal, then loaded via Saved flights. Repeated
   the cut twice, loading directly via the station between attempts.
4. Scanned the Moon and collected dust. Tapped **Settle −0.5** at 132 kg,
   rotated during descent and landed with 30 kg. Waited for “Rewards unsaved”
   to clear, opened tagged Saturn, then plain `/play`.

## Faults

- [Little time to react](evidence/03-cut.jpg) with the suggested Moon target. At 100% thrust
  “Leaving Earth · Cut engine” lasted 2.07 s (5,590 → 5,486 kg), then
  [“Check thrust direction against velocity”](evidence/04-still-firing.jpg) replaced it despite continued
  escape. No danger indication for another 72 s. Sending touch release
  two seconds after the warning lost the tow once in two retries. Portrait
  stopped at 5,480 kg ([“Too fast for the tug”](evidence/08-late.jpg)), landscape at 5,505 kg
  (free tow). Simulation speed varied on software graphics.
- With station controls open, **Flights → New & saved flights** gives the
  same [routine instruction twice](evidence/06-station-save.jpg), white “Dock or close station controls to
  save” and amber “Close station controls or dock to resume autosaving”.
  Both orientations, also after cancelling **Earlier checkpoint** twice.
- Behind [**Fly here?**](evidence/01-moon-preview.jpg) the Moon warns “Impact risk · Thrust off” while
  stationary at 25 m (both orientations). Cleared on acceptance.

## What worked

Both links shed the tags. Untouched previews preserved Saturn (17,517 kg)
and later the serviced Meridian berth (18,000 kg) after the [free tow](evidence/02-free-tow.jpg). An unfamiliar extra
offered **Open clean link**. Fuel alerts at 1,797 and 0 kg remained legible
through rotation. [Recovery](evidence/07-recovered.jpg) restored Earth with 5,846 kg, the Moon target
and one surveyed world. The [station route](evidence/05-no-tow.jpg) also worked (5,737 kg).
The [descent warning, fuel and save lines](evidence/09-low-fuel.jpg) stayed separate in both layouts.
The landed ship resumed at 30 kg with one survey. [Restore](evidence/10-backup.jpg) listed Saturn as the backup.
