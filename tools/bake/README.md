# Reproducing the M7 assets

Each directory contains a standalone generator and an independent
verifier. They both take a single file argument. The shipping copies are
in `public/`. Their names, provenance, format and SHA-256 values are
listed in [CREDITS.md](../../CREDITS.md). The game never needs the
generator or a GPU service at runtime.

Run the following from the repository root on Boat. This builds the
reference in an empty directory and compares the packaged files as
well as both sets of verification results.

```bash
set -euo pipefail
out=$(mktemp -d)
for target in craft earth lens; do
  file="$target.bin"
  if [ "$target" = earth ]; then file=earth-detail.bin; fi
  here="tools/bake/$target"
  g++ -O3 -std=c++17 -x c++ -DCPU_ONLY "$here/bake.cu" -o "$out/$target"
  "$out/$target" "$out/$file"
  python3 -IB "$here/verify.py" "$out/$file"
  python3 -IB "$here/verify.py" "public/$file"
  cmp "$out/$file" "public/$file"
done
```

The distributed files were produced with CUDA by the lead. See the
[operating limits](../../ops/RUNPOD.md) before any new GPU work.
The numerical programs share their kernels between CPU and GPU.
Different math libraries or compiler settings can change floating-point
rounding. The craft finish uses integer arithmetic. Recheck the physical
verifiers and review any digest change before updating a client pin.

The geometry table for gravitational lensing builds separately in
[landing-build.ts](../landing-build.ts). The accretion disc can fall back
to analytic colour, but unverified ray geometry is never displayed.
