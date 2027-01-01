# O1 timeline, 00:00-65:24, by what the pilot was doing.
# R read/look, L load, D decide in menus, F hands on, W wait, O operator work
rows = """0:57 R57|1:11 D14|1:25 R14|1:36 W11|2:00 R24|2:06 W4 F2|2:13 F7|2:36 D23|3:40 W64|4:14 D34|4:18 F4|5:10 O52
5:26 W16|5:36 F10|5:59 D23|6:01 F2|6:21 W20|6:35 O14|6:43 D8|7:03 O20|7:22 W19|8:10 D48|16:40 W510|16:55 O15|17:26 D31
17:42 W10 F6|17:52 D10|18:01 W9|18:15 D14|21:16 W181|21:29 O13|21:39 D10|22:21 W42|22:57 W25 F11|23:07 O10|23:58 F51
24:02 R4|24:38 F30 O6|25:15 O37|25:30 F15|26:09 W39|26:33 W10 D14|26:56 D23|27:05 W9|27:17 D12|38:22 W665|38:38 F5 D11
39:18 D30 W10|39:48 W10 D10 O10|40:31 O31 D12|41:36 D65|41:39 W3|42:04 F25|43:17 D73|50:42 W445|50:54 O12|51:16 D22
51:37 W3 F18|52:14 W25 O12|52:37 D13 F10|52:54 D17|53:43 W29 D20|55:20 O97|57:02 R102|60:23 O201|60:52 R29|61:08 D16
61:45 W21 D16|65:24 O219"""
t = 0
s = dict.fromkeys("RDFWO", 0)
for r in rows.replace("\n", "|").split("|"):
    end, *parts = r.split()
    m, x = map(int, end.split(":"))
    n = sum(int(p[1:]) for p in parts)
    assert m * 60 + x - t == n, (r, m * 60 + x - t, n)
    t = m * 60 + x
    for p in parts:
        s[p[0]] += int(p[1:])
play = t - s["O"]
print(t, s, "play", play)
for k in "WDRF":
    print(k, s[k], f"{s[k]/play:.1%}", f"{s[k]/t:.1%}")
auto = 510 + 181 + 665 + 445
print("autopilot", auto, f"{auto/s['W']:.0%} of waits", "1x", 766 + 817, f"{1583/play:.0%} of play")
two = play + s["D"] + s["R"]
print("menus/reading at double time: wait share", f"{s['W']/two:.1%}")
