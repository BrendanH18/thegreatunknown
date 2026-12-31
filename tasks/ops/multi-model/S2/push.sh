#!/bin/bash
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"
cd "$(dirname "$0")/probes"
for f in "$@"; do boat scp "$f" bx_5uvwq2w8:/home/user/tgu/s2/"$f" 2>&1 | grep -i error & done; wait
