#!/bin/bash
# Run in the foreground under boat exec --detach. Boat owns the process tree.
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d /tmp/tgu-host.XXXXXXXX)
cleanup() {
  trap '' HUP INT TERM
  # The only background child is sudo. Also cover a signal immediately after fork.
  local worker=${!:-}
  if [[ -n $worker ]]; then
    kill -TERM "$worker" 2>/dev/null || true
    wait "$worker" || true
  fi
  chmod -R u+w "$stage"
  rm -rf -- "$stage"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
trap 'exit 129' HUP

# Keep the stage private until all copies have succeeded. Node lives under
# the builder's home on Boat, which the service must never be able to enter.
node tools/host-build.ts "$stage"
install -m 0555 "$(command -v node)" "$stage/node"
# Keep the relative import from host.ts to the public cloud protocol.
install -d -m 0755 "$stage/tools" "$stage/src/core"
install -m 0444 tools/{host,host-build,server-policy}.ts "$stage/tools/"
install -m 0444 src/core/cloudProtocol.ts "$stage/src/core/"
project=$PWD
cd "$stage"
chmod -R a=rX dist artifacts
chmod 0555 .
sudo -n -u nobody -- /bin/sh -ec '
  test "$(id -u)" != 0
  test ! -x "$1"
  test ! -r "$1"
  test ! -w "$1"
  test ! -x "$2"
  test ! -r "$2"
  test ! -w "$2"
  test ! -w .
  exec /usr/bin/env -i /usr/bin/setpriv --no-new-privs \
    ./node --permission --allow-fs-read="$PWD" tools/host.ts
' sh "$HOME" "$project" </dev/null &
wait "$!"
