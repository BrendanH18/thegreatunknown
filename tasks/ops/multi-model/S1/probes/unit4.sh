#!/bin/bash
# unit3.sh <tgu|prev|old> <filter>: runs s4.unit.ts there under its own name.
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"; cd "$(dirname "$0")"; n=s4$2
timeout 116 boat exec bx_c3gfra2r --timeout 112 "cd ~/$1 && echo $(gzip -c s4.unit.ts | base64 -w0) | base64 -d | gunzip > tests/$n.test.ts && timeout 105 npx vitest run tests/$n.test.ts --disable-console-intercept -t '$2 ' 2>&1 | grep -v '^$' | cut -c1-380; rm -f tests/$n.test.ts" </dev/null | node -e 'const o=JSON.parse(require("fs").readFileSync(0));console.log(o.stdout,o.stderr)'
