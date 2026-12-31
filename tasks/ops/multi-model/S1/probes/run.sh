#!/bin/bash
# Usage: run.sh 'cmd1' 'cmd2' ... syncs the probes and runs them together in the sandbox, 100 s limit each.
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"
cd "$(dirname "$0")"
b=$(tar cz *.mjs | base64 -w0)
c="mkdir -p ~/s1/out; cd ~/s1; echo $b | base64 -d | tar xz;"; i=0
for x in "$@"; do n=$(echo "$x" | tr -c 'A-Za-z0-9\n' _); c="$c (timeout ${T:-100} node $x > out/$n.log 2>&1 </dev/null) & "; l="$l $n"; done
c="$c wait; for f in $l; do echo \"=== \$f\"; cut -c1-${W:-1300} out/\$f.log; done"
timeout 117 boat exec bx_v982yny7 --timeout 114 "$c" </dev/null | node -e 'const t=require("fs").readFileSync(0,"utf8");try{const o=JSON.parse(t);console.log(o.stdout||"",o.stderr||"")}catch{console.log(t)}'
