#!/bin/bash
# queue.sh <lanes> 'probe args' ...  runs the probes detached, <lanes> at a time.
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"
cd "$(dirname "$0")"; k=$1; shift; b=$(tar cz *.mjs | base64 -w0); q=$(printf '%s\n' "$@" | base64 -w0)
timeout 60 boat exec bx_tbb8r7cj --timeout 50 "mkdir -p ~/s1/out; cd ~/s1; echo $b | base64 -d | tar xz; echo $q | base64 -d > q.\$\$; cat > one.sh <<'X'
n=\$(echo \"\$1\" | tr -c 'A-Za-z0-9\n' _); timeout ${T:-500} node \$1 > out/\$n.log 2>&1 </dev/null
X
setsid nohup xargs -a q.\$\$ -d '\n' -n1 -P$k bash one.sh >/dev/null 2>&1 & echo queued" </dev/null | grep -o '"stdout":"[^"]*"'
