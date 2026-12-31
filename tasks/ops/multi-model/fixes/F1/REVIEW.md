# F1 review · e44f8c01

**Approve with small corrections.** One correction. No saves were lost.

## Correct this

`src/ui/flightMenu.ts:342-347`. `!notice` also turns false when **Try again**
is pressed ("Preparing flight…") or fails. In the game with an Earth save, the
button lost its gold and dropped from y 288 to 443, below Earth's
**Load save** for 0.5 s in Chromium and 2.5 s in WebKit.
After a failed restart the card said "Try again" with nothing gold and
Earth's **Load save** first. The gold went on 4 of 4 traced presses. Moving the
button also drops keyboard focus, on a press and after switching tabs.

Smallest change, tried on the card:

```ts
const first = current?.revision === 0 && !ownCopy && (retryFirst || !notice)
// around the move:
const focused = document.activeElement === retry
// …before/after…
if (focused) retry.focus({ preventScroll: true })
```

Add press, failure and focus steps to the crash card test.

## Crash card

| This flight has | Gold and first |
| --- | --- |
| Nothing, with or without another flight | **Try again** |
| Save | **Load save** |
| Checkpoint | **Load earlier checkpoint** |
| Recovery copy | **Recover** |
| Save, and another flight's recovery copy | **Load save** gold, **Recover** first |
| Unreadable save or copy, blocked storage, check running | None |

From a component replay, partly repeated in the game. The advice is right.
An unreadable *other* save also removes the gold, harmlessly. A stale **Try again** left
another tab's new save intact.

## Checked and sound

- **Fly from Earth** left at touchdown, also with 5 s hashing delays: the landing
  survived as a recovery copy. A new guest got **Start lesson**. Hidden while
  hovering, walking, climbing and crashed. At 320 × 568 it needs a scroll.
- Homepage: clear at all four sizes, no linked pictures, no early flight code.
  `/play` asks for JavaScript when it's off.
- All seven new or changed browser tests pass, and fail with the fix undone.

## For the lead

- Signed in with a cloud-only Sandbox save, the card shows gold **Try again** and
  doesn't mention the cloud. The cloud save was unchanged.
- The installed app still can't open offline (no service worker).

## Not tested

Real accounts and devices, or **Fly from Earth** signed in. Mars and Exploration
rest on the builder's tests.
