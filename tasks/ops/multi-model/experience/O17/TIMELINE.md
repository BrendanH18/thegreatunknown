# O17 · Guest flights, 31 December 2026

Boat bx_3u9kjyw4 · supplied preview · Playwright 1.66 under Xvfb. Firefox 162 (F) and WebKit 27.2 (W) side by side, 1366×768 High. Fresh guests. No source inspection. Sampled animation callbacks/s F 25, W 6.

Real | Game | Screen and action | JPEG
---|---|---|---
0:00–0:19 | 400 km | “Play now” → “Your first orbit” → “Start tutorial”. “Measure how much higher you’ll fly.” Ship visible within 5–7 s. | [01](01-firefox-home.jpg)–[02](02-webkit-ship.jpg)
0:23–0:38 | 1× | “Fly silent”. `F` scanned (+4 data after 4–6 s). `C` collected (+2 resources). “Rewards unsaved” visible after 4 s in W only. | [03](03-webkit-dust.jpg)
0:38–0:52 | Paused | `M` → “Use 10 m/s” → “Add burn” → “Review burn”. Forecast 400.0 → 435.4 km. | [04](04-firefox-added.jpg)
0:52–2:19 | 60 s + 1 s | “Execute next burn”. Waited F 61 s, W 76 s. Speed 7.673 → 7.683 km/s. `M` → “Lesson complete”, measured 435.4 km (−0.19 m). Firefox scrollbar briefly overlapped digits. Finish → “Target the Moon”. | [05](05-firefox-compare.jpg)–[06](06-webkit-compare.jpg)
2:24–2:36 | Moon | Opened `/play?seed=1&body=moon&lat=15&lon=112`. Waited 4–7 s. Rate assist held 25 m. “Land to autosave”. | [07](07-webkit-moon.jpg)
2:36–4:23 | 0.50 m/s down | “Settle −0.5” → “Autosave paused · Wait to reload” → “Landed” after F 55 s, W 107 s. Hull 100%, tilt 0.7°. | [08](08-firefox-landed.jpg)–[09](09-webkit-landed.jpg)
3:49–5:06 | Paused | Flights → New & saved flights. Exports confirmed rewards and separate slots. Earth reloaded with 17,944 kg. | [10](10-webkit-saved.jpg)
5:09–7:04 | 100×→10×→1× | Found warp keys in Settings. Coasted F 44 s, W 59 s. Reached 435.4 km without fuel use. Reloaded Sandbox, still landed. | [11](11-firefox-highorbit.jpg)
7:09–10:00 | Paused 99 s, then 1× | Esc twice. Still landed, fuel unchanged. | —

Exported game time (Earth + Moon) was F 46:32 + 1:02, W 46:27 + 0:59. Waits excluding pause ≈3 and ≈4 minutes.

Chromium 160 matched wording, rewards and 435.4 km (−0.20 m). Landed at 9:31, hull 100%. “Rewards unsaved” cleared. Its time slider wrapped below the input ([12](12-chromium-compare.jpg)).

WebKit showed grey selectors. No console or page errors. Firefox warned about textures and microtasks, plus “WebGL context was lost” when switching saves. Both switches worked. WebKit warned about preload, Chromium about graphics.

## Rotation · high confidence in an emulator fault

WebKit iPhone 13, scale 1. Five round trips each. White strips at 1.2 s on 39/40 turns. Orbit (Low) 10/10 [13](13-orbit-landscape.jpg)–[14](14-orbit-portrait.jpg), Chase 9/10 [15](15-chase-portrait.jpg), cockpit 10/10 [16](16-cockpit-landscape.jpg), landing 10/10 [17](17-landing-landscape.jpg) and full-page WebGL control 10/10 [18](18-canvas-landscape.jpg)–[19](19-canvas-portrait.jpg).

On failed landscape turns, `innerWidth/Height` became 844×390. Document client and scroll size, canvas client and drawing buffer stayed 390×844. On return, dimensions reversed. `visualViewport` matched the window on 36/39 game failures and 0/10 control failures.

Another 6 s, scrolling 40 px, dispatching resize and repeating identical dimensions didn’t help. Changing to 843×390 restored the previous 844×390 layout ([20](20-orbit-resized.jpg)). Control also failed 10/10 at DPR 3. With only `isMobile` disabled, Orbit and control each fitted 10/10 times. Physical Safari untested.
