#!/usr/bin/env bash
# Opt-in Linux diagnostic only. No installer, package operations or outbound
# connectivity. Fail if the isolated namespace or the expected wrapper is absent.
set -euo pipefail
git rev-parse HEAD
wrapper=$(readlink -f "$(type -P sfw)")
[[ "$wrapper" == */dist/sfw.mjs && -x "$wrapper" ]]
manifest="${wrapper%/dist/sfw.mjs}/package.json"
node -e '
  const {name,version} = require(process.argv[1])
  if (name !== "sfw" || version !== "2.0.6") process.exit(1)
  console.log("npm wrapper", version)
' "$manifest"
sha256sum "$wrapper" | cut -d' ' -f1

# Give the unchanged wrapper an empty installation root. Copy no binaries
# or cache state. Only the current node and isolated sfw are on PATH.
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
mkdir "$scratch/bin" "$scratch/dist"
cp "$manifest" "$scratch/package.json"
cp "$wrapper" "$scratch/dist/sfw.mjs"
cmp "$wrapper" "$scratch/dist/sfw.mjs"
ln -s ../dist/sfw.mjs "$scratch/bin/sfw"
ln -s "$(type -P node)" "$scratch/bin/node"

status=0
unshare --user --map-root-user --net -- env -i PATH="$scratch/bin" HOME="$scratch" \
  node tools/ci/firewall/check.mjs >"$scratch/result" 2>&1 || status=$?
[[ $status == 1 && -s "$scratch/.sfw-cache/next-check" && ! -e "$scratch/.sfw-cache/latest" ]]
expected='[sfw] Failed to prepare firewall binary: Unable to fetch latest release and no valid cached release found.'
grep -Fx "Socket Firewall startup failed (1). $expected" "$scratch/result"
echo 'Expected cold failure reproduced in a private network namespace. No package command.'
