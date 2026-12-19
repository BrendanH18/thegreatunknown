#!/bin/bash
# Boat, clean checkout, after the release build and a frozen install.
set -euo pipefail
unset LD_PRELOAD LD_LIBRARY_PATH
# Run the same observer on both sides of a comparison. The working
# directory still supplies its own clean release, revision and route policy.
observer=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
test -z "$(git status --porcelain)"
test "$(uname -m)" = x86_64
rev=$(git rev-parse HEAD)
out=${1:?absolute empty bundle directory}
[[ "$out" == /* && ! -e "$out" && ! -e "$out.tar.gz" && ! -e "$out.json" ]]
umask 077
mkdir -p "$out"/{lib,chrome/locales,site,core/lib}
node --input-type=module - "$rev" "$out" <<'NODE'
import {mkdirSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {previewHeaders} from './tools/server-policy.ts'
import {readBuild,mimeType} from './tools/host-build.ts'
const files = readBuild('dist')
const entry = files.get('/index.html').toString().match(/<script type="module"[^>]*src="([^"]+)"/)
if (!entry || !files.get(entry[1])?.includes(process.argv[2])) throw Error('Stale build')
const out = process.argv[3]
const types = {}
if(files.get('/v1.r32f')?.length !== 2113536) throw Error('Missing optics')
for (const [path, data] of files) {
  const file = out + '/site' + path
  mkdirSync(dirname(file), {recursive:true})
  writeFileSync(file,data,{flag:'wx'})
  types[path] = mimeType(path)
}
writeFileSync(out+'/routes.json',JSON.stringify({headers:previewHeaders,types}))
NODE
printf '%s\n' "$rev" > "$out/revision"
node --input-type=module > "$out/stack.json" <<'NODE'
import {readFileSync} from 'node:fs'
const version = name => JSON.parse(readFileSync('node_modules/'+name+'/package.json')).version
console.log(JSON.stringify({node:process.versions.node,playwright:version('@playwright/test'),three:version('three')}))
NODE
cp "$observer"/{trace,profile,driver,browser,proof,hole,timing}.mjs "$out/"
cp "$observer"/{summary.schema.json,run.sh} "$out/"
/usr/bin/cc -std=c11 -Wall -Wextra -Werror -O2 -s "$observer/../preflight/vulkan.c" -ldl -o "$out/vkcheck"
nodebin=$(command -v node)
chrome=$(node -p "require('@playwright/test').chromium.executablePath()")
src=$(dirname "$chrome")
cp "$nodebin" "$out/node"
core=node_modules/.pnpm/playwright-core@1.66.0/node_modules/playwright-core
cp "$core"/{index.js,index.mjs,package.json,browsers.json,LICENSE,NOTICE,ThirdPartyNotices.txt} "$out/core/"
cp "$core"/lib/{bootstrap.js,coreBundle.js,package.js,serverRegistry.js,utilsBundle.js,*.LICENSE,webp_codec.wasm} "$out/core/lib/"
cp "$src"/{chrome,chrome_crashpad_handler,icudtl.dat,chrome_100_percent.pak,chrome_200_percent.pak,resources.pak,v8_context_snapshot.bin,libEGL.so,libGLESv2.so,libvulkan.so.1} "$out/chrome/"
cp "$src/locales/en-US.pak" "$out/chrome/locales/"
cp "$src"/ABOUT "$out/chrome/"
# Use the destination's glibc and NVIDIA driver. Bring the non-driver
# browser dependencies already installed in the Boat image.
for bin in "$chrome" "$nodebin"; do
  ldd "$bin" | awk '/=> \// {print $3}' | while read -r lib; do
    case "$(basename "$lib")" in
      libc.so.*|libm.so.*|libdl.so.*|libpthread.so.*|librt.so.*|libresolv.so.*|libutil.so.*) continue ;;
    esac
    [[ "$(realpath "$lib")" = /usr/lib/x86_64-linux-gnu/* ]]
    cp -L "$lib" "$out/lib/"
  done
done
for name in libnssckbi.so libsoftokn3.so libfreeblpriv3.so libfreebl3.so libnssdbm3.so libvulkan.so.1; do
  path=/usr/lib/x86_64-linux-gnu/$name
  if [ -f "$path" ]; then cp -L "$path" "$out/lib/"; fi
done
test -f "$out/lib/libvulkan.so.1"
cd "$out"
test -z "$(find . ! -type d ! -type f -print -quit)"
test -z "$(find . -type f -links +1 -print -quit)"
find . -mindepth 1 -print0 | LC_ALL=C grep -zEv '^\./[A-Za-z0-9_+-][A-Za-z0-9_+.-]*(/[A-Za-z0-9_+-][A-Za-z0-9_+.-]*)*$' && exit 1
test "$(du -sb . | cut -f1)" -lt 805000000
find . -type f ! -name MANIFEST -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > MANIFEST
if grep -Eiq 'swiftshader|nvidia|libcuda|libvulkan_lvp|\.map$' MANIFEST; then exit 1; fi
sha256sum --quiet --check MANIFEST
tar --format=ustar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -cf - . | gzip -2n > "$out.tar.gz"
test "$(stat -c %s "$out.tar.gz")" -le 268435456
gzip -t "$out.tar.gz"
node --input-type=module - "$out.tar.gz" > "$out.json" <<'NODE'
import {createHash} from 'node:crypto'
import {readdirSync,statSync,readFileSync,createReadStream} from 'node:fs'
const paths = readdirSync('.',{recursive:true})
const files = paths.filter(p=>statSync(p).isFile())
async function receipt(file){
 const hash=createHash('sha256')
 for await(const chunk of createReadStream(file)) hash.update(chunk)
 return {sha256:hash.digest('hex'),bytes:statSync(file).size}
}
console.log(JSON.stringify({sha:readFileSync('revision','utf8').trim(),
 archive:await receipt(process.argv[2]),manifest:await receipt('MANIFEST'),
 files:files.length,directories:1+paths.length-files.length,
 bytes:files.reduce((n,p)=>n+statSync(p).size,0),roots:readdirSync('.').sort()}))
NODE
cat "$out.json"
