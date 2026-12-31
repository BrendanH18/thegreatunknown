#!/bin/bash
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"
timeout 60 boat exec bx_c3gfra2r --timeout 50 "cd ~/s1/out; pgrep -af 'node [a-z]*.mjs' | cut -c1-80; for f in $*; do echo \"=== \$f\"; cut -c1-${W:-700} \$f*.log; done" </dev/null | node -e 'const o=JSON.parse(require("fs").readFileSync(0));console.log(o.stdout,o.stderr)'
