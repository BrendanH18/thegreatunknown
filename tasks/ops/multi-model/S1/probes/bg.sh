#!/bin/bash
# Start long probes detached in the sandbox. Read them with logs.sh.
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"
cd "$(dirname "$0")"; b=$(tar cz *.mjs | base64 -w0)
c="mkdir -p ~/s1/out; cd ~/s1; echo $b | base64 -d | tar xz;"
for x in "$@"; do n=$(echo "$x" | tr -c 'A-Za-z0-9\n' _); c="$c setsid nohup timeout ${T:-900} node $x > out/$n.log 2>&1 </dev/null & "; done
timeout 60 boat exec bx_c3gfra2r --timeout 50 "$c echo started" </dev/null | grep -o '"stdout":"[^"]*"'
