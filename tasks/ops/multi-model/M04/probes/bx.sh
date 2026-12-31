#!/bin/bash
boat exec bx_xjpaksq9 --timeout "${2:-230}" "cd ~/tgu && { $1
}" | python3 -c "
import sys,json
d=json.load(sys.stdin); print(d.get('stdout','')); e=d.get('stderr','')
print('STDERR',e[-1500:]) if e else None; print('exit',d.get('exitCode'),'timeout' if d.get('timedOut') else '')"
