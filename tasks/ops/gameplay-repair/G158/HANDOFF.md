# G158 · WebKit crashes before the landing panel mounts

On Boat `bx_ybj9ncwb` at `7dd6e70c`, Linux WebKit 27.2 (Playwright
1.66.0, revision 2405) crashed while creating the second page. The
first test had closed its context. Playwright never supplied `page` to
`mount`, so the second test reached neither `page.route` nor the import.
The worker reported the 30 s `beforeEach` timeout at panel.pw.ts:6.

```sh
DEBUG=pw:api,pw:browser pnpm exec playwright test -c tests/landing-deck/playwright.config.ts \
  --workers=1 --project=webkit --repeat-each=8 -g 'both taps|chosen speed'
```

The unchanged three-engine suite passed 183/183 with one worker. The
first focused run passed 16/16. Over Boat SSH the logged batches passed
16, 16 and 15 of 16. Case 2 in batch three failed after the slider test.
The relevant log lines were

```text
pw:api <= browser.newContext succeeded +2ms
pw:api => browserContext.newPage started +0ms
pw_run.sh: line 25: 45861 Segmentation fault      (core dumped)
pw:browser [pid=45854] <process did exit: exitCode=139, signal=null> +6ms
pw:api => browser.close started +30s
```

A temporary Vite HTML page with a static import and no route interception
passed 16, 16 and 12 of 16. Cases 2, 6, 8 and 16 in its last batch all
lost MiniBrowser with exit 139 during `browser.newContext()`.

This standalone control also crashed on pair 17, second `newPage()`,
at 19:39:24 UTC. MiniBrowser PID 54512 exited 139 and Node 24.22.1
reported an unsettled await. Both pages start at `about:blank`. This
requires no Vite, gameplay, navigation or test hook.

```sh
DEBUG=pw:browser,pw:api node --input-type=module <<'JS'
import { webkit } from '@playwright/test'
for (let i = 0; i < 32; i++) {
  const browser = await webkit.launch()
  for (let j = 1; j <= 2; j++) {
    console.log('Pair', i + 1, 'context', j)
    const context = await browser.newContext({ hasTouch: true })
    const page = await context.newPage()
    console.log(page.url())
    await context.close()
  }
  await browser.close()
}
JS
```

The native fault remains unresolved. No fixture or production change,
retry or timeout adjustment. This does not establish behaviour on Safari.
