#!/bin/bash
export PATH="$PATH:$HOME/.local/share/fnm/aliases/default/bin"
boat exec bx_5uvwq2w8 --timeout "${T:-230}" "$1" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("stdout","")); print(d.get("stderr","")[-1500:])'
