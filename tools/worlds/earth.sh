#!/usr/bin/env bash
# Run from the repository root in Boat. Verify the NASA images before conversion.
# Ubuntu 24.04, ImageMagick 6.9.12-98 Q16, libwebp 1.3.2, gzip 1.12.
set -euo pipefail
out="$PWD/public/worlds/earth"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
nasa=https://assets.science.nasa.gov/content/dam/science/esd/eo
curl --fail --silent --show-error --retry 2 -o day.jpg \
  "$nasa/images/bmng/bmng-topography/july/world.topo.200407.3x21600x10800.jpg"
curl --fail --silent --show-error --retry 2 -o lights.jpg \
  "$nasa/images/imagerecords/144000/144897/BlackMarble_2016_3km_gray.jpg"
curl --fail --silent --show-error --retry 2 -o cloud.tif \
  "$nasa/content-feature/bluemarble/images/cloud_combined_2048.tif"
sha256sum -c <<'RAW'
40a42c4511ccfbcdc6928d026a50da190e718772c7e6141ebd4ee9dbe946eda8  day.jpg
3fbc8aae3529dc1ebfcf3aa9361bd3dfc11d19950a6af6d8ed2df61bd8b0134d  lights.jpg
cf8624a20779435f70d32372f0ab0c43f2c781e527c1f902c6b3c894d2e0455c  cloud.tif
RAW

convert cloud.tif -strip -quality 95 cloud.webp
# The source has a bright wedge ending at 180° E north of 83.6° N.
# Extend the surrounding BMNG ocean colour across it, clear of Greenland.
convert -define jpeg:size=8192x4096 day.jpg -resize 4096 -fill '#020514' \
  -draw 'rectangle 0,0 4095,70 rectangle 4070,70 4095,76' \
  -unsharp 0x1+0.7+0 -strip -quality 92 day-4096.webp
convert -define jpeg:size=12288x6144 day.jpg -resize 8192 -fill '#020514' \
  -draw 'rectangle 0,0 8191,141 rectangle 8140,141 8191,152' \
  -unsharp 0x1+1+0 -strip -quality 92 day-8192.webp
for width in 4096 8192; do
  # Drop the compression floor. Avoid a .gz extension, which makes some
  # static hosts set Content-Encoding and silently decompress twice.
  convert lights.jpg -resize "$width" -unsharp 0x1+1+0 -black-threshold 2% -depth 8 gray:- |
    gzip -9nc > "lights-$width.bin"
done
sha256sum -c <<'DERIVED'
55eb59b2f0f17c459e3a8efce27d21e3ba296792bb6e0cc9900b41b7c46522bb  cloud.webp
0cea319d88d3ac2e49dd2fc2d0e8b74e5e28e0fd902d72261dcaf817bc5e68fa  day-4096.webp
a36960c3a3e2d0ccb6e4a529b637a272fb52257294126a46dd8c3de6dff4efd4  day-8192.webp
8b240f161077ed2895745eadc844ffecb107258aaaa591956e0137f456d93455  lights-4096.bin
eeabbc0f84c5271245c7aef17a70dfb1664ac283d9f658abe7bef031059108c6  lights-8192.bin
DERIVED
mkdir -p "$out"
cp *.webp *.bin "$out/"
wc -c *.webp *.bin
