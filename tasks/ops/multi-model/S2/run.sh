#!/bin/bash
# run.sh <logname> <project> <filter...> : detached probe run
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"
l=$1; p=$2; shift 2
boat exec bx_5uvwq2w8 --detach "cd ~/tgu/s2 && mkdir -p out && npx playwright test $* -c pw.config.ts --project=$p --output=res-$l > $l.log 2>&1; echo DONE >> $l.log" | grep -o '"pid":[0-9]*'
