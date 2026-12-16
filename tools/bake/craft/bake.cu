// Survey skiff, original procedural material plates. One texel per thread.
// Fixed point throughout: heights in 1/256 texel, power-of-two filter weights.
// All signed intermediates fit int32. Only the lattice hash wraps (uint32).
#include <cstdint>
#include <cstdio>
#include <vector>
#ifndef CPU_ONLY
#include <cuda_runtime.h>
#define HD __host__ __device__
#else
#define HD
#endif

using Byte = unsigned char;
constexpr int side = 128, area = side * side, pixels = area * 4;
constexpr int bytes = pixels * 8;
constexpr Byte header[32] = {
    'S','K','I','F','F','0','7',0, 1,0,0,0, 128,0,0,0,
    128,0,0,0, 8,0,0,0, 4,0,0,0, 0,0,8,0
};
HD int high(int a, int b) { return a > b ? a : b; }
HD int low(int a, int b) { return a < b ? a : b; }
HD int magnitude(int n) { return n < 0 ? -n : n; }
HD Byte pack(int n) { return Byte(low(255, high(0, n))); }

// Periodic value noise on a single fixed lattice. No mutable random state.
HD int grain(int x, int y) {
    std::uint32_t h = (x & 127) + 128 * (y & 127) + 0x137ace0u;
    h = (h ^ (h >> 16)) * 0x7feb352du;
    h = (h ^ (h >> 15)) * 0x846ca68bu;
    return int((h ^ (h >> 16)) & 255u) - 128;
}
HD int noise(int x, int y, int w, int h) {
    int a = x & (w - 1), b = y & (h - 1);
    int u = x - a, v = y - b;
    int p = grain(u, v) * (w-a) + grain(u+w, v) * a;
    int q = grain(u, v+h) * (w-a) + grain(u+w, v+h) * a;
    return (p * (h-b) + q * b) / (w*h);
}
struct Surface {
    int height, tint, rough, metal;
};
HD Surface surface(int type, int x, int y) {
    x &= 127;
    y &= 127;
    const int fine = grain(x,y), brush = noise(x,y,32,1);
    const int bloom = noise(x,y,16,16);
    if (type == 0) {
        // Ceramic enamel. Gaskets, quarter-turn catches and a single
        // recessed inspection hatch with chamfered corners.
        int u = magnitude(x-64), v = magnitude(y-64);
        int hatch = high(high(u-28,v-18),u+v-41);
        int edge = low(64-high(u,v),magnitude(hatch));
        int a = magnitude(u-56), b = magnitude((y & 63)-32);
        int catchR = a*a + b*b;
        if (catchR <= 10) {
            bool slot = a == 0 && b < 2;
            return {slot ? -148 : catchR >= 7 ? -100 : 20, slot ? 78 : 163, 84, 170};
        }
        if (edge == 0) return {-192, 84, 166, 4};
        // Restrict flecks of exposed substrate to the bevel.
        int chip = edge <= 2 ? high(0, fine + bloom/2 - 64) : 0;
        return {-high(0,3-edge)*20 + fine/20 - chip/3,
                (hatch < 0 ? 210 : 229) + fine/22 + bloom/19 - chip/2,
                117 + fine/10 + bloom/12 - chip/3, 9 + chip};
    }
    if (type == 1) {
        // Rolled metal. Darker tooling marks follow the draw direction.
        int cut = high(0, noise(x+12,y,64,1) - 94);
        return {brush/8 + fine/28 - cut, 222 + brush/8 + bloom/16 - cut,
                82 + brush/4 + fine/15 - cut/2, 192 + brush/10 - cut};
    }
    if (type == 2) {
        // Pinched foil. Bias the diagonal folds around the stitched hem.
        int crease = magnitude(noise(x+y, y-x, 16, 8) + noise(x,y,4,4)/3);
        int hem = low(y,128-y);
        int quilt = noise(x,y,32,32) + crease + noise(x,y,8,8)/3;
        if (hem < 2) return {-40, (x & 4) ? 172 : 198, 123, 127};
        return {quilt * low(8,hem) / 4, 218 + crease/6 + fine/14,
                77 + crease/5 + fine/8, 164 + bloom/8};
    }
    // Staggered sintered radiator bricks with proud, softened corners.
    int row = y/32;
    int u = magnitude(((x + (row & 1)*32) & 63)-32);
    int v = magnitude((y & 31)-16);
    int gap = low(low(32-u,16-v),46-u-v);
    int kiln = grain(x/64 + ((x & 63) + (row & 1)*32)/64, row);
    if (gap <= 0) return {-125, 100, 177, 19};
    return {-high(0,3-gap)*22 + fine/15 + kiln/8, 218 + kiln/7 + fine/16,
            115 + kiln/8 + fine/9, 69 + bloom/8};
}

HD void bakePixel(Byte* out, int i) {
    int x = i % side, y = (i/side) % side, type = i/area;
    Surface s = surface(type,x,y);
    int dx = surface(type,x-1,y).height - surface(type,x+1,y).height;
    int dy = surface(type,x,y-1).height - surface(type,x,y+1).height;
    // Horizon AO, eight azimuths at four radii. Use the steepest
    // positive rise per direction, bounded rational obscurance.
    int blocked = 0;
    for (int u = -1; u <= 1; ++u) for (int v = -1; v <= 1; ++v) {
        if (!u && !v) continue;
        int slope = 0;
        for (int d = 1; d <= 8; d *= 2) {
            int h = surface(type,x+d*u,y+d*v).height;
            slope = high(slope,(h-s.height)/d);
        }
        blocked += 255*slope / ((u && v ? 362 : 256) + slope);
    }
    // First four slices: tangent slopes XY, ambient visibility, diffuse
    // multiplier (224 = 1). Last four: perceptual roughness, metallic
    // fraction and signed height centred at 32768, low byte first.
    Byte* p = out + i*4;
    p[0] = pack(128 + dx/4);
    p[1] = pack(128 + dy/4);
    p[2] = pack(255 - blocked/8);
    p[3] = pack(s.tint);
    p += pixels * 4;
    p[0] = pack(s.rough);
    p[1] = pack(s.metal);
    p[2] = Byte(s.height + 32768);
    p[3] = Byte((s.height + 32768) >> 8);
}
#ifndef CPU_ONLY
__global__ void bakeCraft(Byte* out) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < pixels) bakePixel(out,i);
}
#endif

int main(int argc, char** argv) {
    if (argc != 2) return 2;
    std::vector<Byte> data(bytes);
#ifdef CPU_ONLY
    for (int i = 0; i < pixels; ++i) bakePixel(data.data(),i);
#else
    Byte* device = nullptr;
    if (cudaMalloc(&device,bytes) != cudaSuccess) return 3;
    bakeCraft<<<(pixels+127)/128,128>>>(device);
    bool ok = cudaGetLastError() == cudaSuccess &&
              cudaMemcpy(data.data(),device,bytes,cudaMemcpyDeviceToHost) == cudaSuccess;
    if (cudaFree(device) != cudaSuccess || !ok) return 4;
#endif
    std::FILE* file = std::fopen(argv[1],"wb");
    if (!file) return 5;
    bool written = std::fwrite(header,1,sizeof header,file) == sizeof header &&
                   std::fwrite(data.data(),1,bytes,file) == bytes;
    return std::fclose(file) == 0 && written ? 0 : 6;
}
