# G35 · Keep a chosen flight through sign-in

On `6bbb2171`, Chromium reproduced RA2 with a local pilot whose Earth
flight targeted the Moon. With the session expired, opening
`/play?mode=unknown&galaxy=42` offered seed 42. After **Sign in** and
**Continue to flight**, the target was the Moon again.

## Launch contract

The flight chooser already records the request on the current history
entry. When the remembered pilot chooses **Sign in**, the account link
can now carry that canonical `pendingStart`. For example, the sign-in
destination and return address are both `/account?mode=unknown&galaxy=42`.
The account page checks the request again. After the existing session
and selection checks, **Continue to flight** opens the matching explicit
`/play` link. Normal launch cleanup, occupied-slot review and reload
rules apply. The request grants no permission to replace a save.

Both the SDK and its forms use the same addresses. Switching forms can
carry the request through `/account?signup&mode=unknown&galaxy=42`.
New registration still opens the welcome briefing. Guest play and the
first-flight tutorial retain their own choices. Ordinary sign-in still
returns to `/account` and continues to plain `/play`.

Only the existing mode and optional distant seed can round-trip through
the launch parser and serializer. No general return URL, other query
fields, fragment, pilot identifier, save or new storage key is involved.
Shared locations, device tests, Earth Return and the chooser are unchanged.

## Verification

Boat `bx_a9w6tmvw` used the local pilot fixture and isolated save API.
The new journey opened World 1 and retained seed 42 on reload. On a
second expired sign-in it restored the pending Earth choice without
forwarding the unrelated parameter or fragment. Reload during Start over
asked again and the Earth save was unchanged. Switching to guest from a
Sandbox request showed the guest's Earth briefing.

The production bundle, TypeScript, scoped ESLint and Prettier checks
passed. All 49 tests in the Clerk, player, launch, shared spot and
flight resume unit suites passed. The focused Playwright run passed
13 cases each in desktop Chromium and Linux WebKit, including the new
journey at 1120 × 750 and 390 × 844 with touch. Other cases covered
ordinary sign-in, form switching, guest saves, selected pilot changes,
mixed shared links and the device lab. The five source and test files
matched the local Git hashes. The Boat was deleted and returned 404.

Real Clerk sign-in, social provider callbacks and native Apple devices
were outside this check. No visible controls or copy changed.
