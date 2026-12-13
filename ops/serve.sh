#!/bin/bash
# Run in the foreground under boat exec --detach. Boat owns the process tree.
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d /tmp/tgu-host.XXXXXXXX)
cleanup() {
  chmod -R u+w "$stage"
  rm -rf -- "$stage"
}
trap cleanup EXIT

# Keep the stage private until all copies have succeeded. Node lives under
# the builder's home on Boat, which the service must never be able to enter.
node tools/host-build.ts "$stage"
install -m 0555 "$(command -v node)" "$stage/node"
install -m 0444 tools/{host,host-build,server-policy}.ts "$stage/"
cd "$stage"
chmod 0444 dist/index.html dist/assets/*.js
chmod 0555 dist/assets dist .
sudo -n -u nobody -- /bin/sh -ec '
  test "$(id -u)" != 0
  test ! -x /home/user
  test ! -r /home/user
  test ! -w .
  exec /usr/bin/env -i /usr/bin/setpriv --no-new-privs \
    ./node --permission --allow-fs-read="$PWD" host.ts
' </dev/null
