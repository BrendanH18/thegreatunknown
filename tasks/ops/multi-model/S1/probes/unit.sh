#!/bin/bash
# Run s1.unit.ts in the sandbox. $1 = checkout there, $2 = test name filter.
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"; cd "$(dirname "$0")"
timeout 115 boat exec bx_v982yny7 --timeout 110 "cd ~/$1 && echo $(base64 -w0 s1.unit.ts) | base64 -d > tests/s1.test.ts && timeout 100 npx vitest run tests/s1.test.ts --disable-console-intercept ${2:+-t '$2'} 2>&1 | cut -c1-420; rm -f tests/s1.test.ts" </dev/null | node -e 'const o=JSON.parse(require("fs").readFileSync(0));console.log(o.stdout,o.stderr)'
