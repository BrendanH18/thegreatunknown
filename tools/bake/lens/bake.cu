// M7 Schwarzschild disc. One texel per (inverse radius, observed/emitted
// frequency ratio). Shared double-precision quadrature, rounded once to f32.
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <limits>
#include <vector>
#ifndef CPU_ONLY
#include <cuda_runtime.h>
#define SAMPLE __device__
#else
#define SAMPLE
#endif

constexpr int width = 512, height = 128, count = width * height;
static_assert(sizeof(float) == 4 && std::numeric_limits<float>::is_iec559);

// Photon redshift transports Planck spectra to T_obs = g T_emit.
// Integrate three ideal 80 nm bands and balance against a 5600 K source.
// The display temperature scale is illustrative, independent of hole mass.
SAMPLE double band(double centre, double temperature) {
    double value = 0.0, reference = 0.0;
    for (int i = 0; i < 32; ++i) {
        const double nm = centre - 40.0 + (i + 0.5) * 2.5;
        const double c = 14387769.0 / nm;
        const double a = 550.0 / nm;
        const double w = a * a * a * a * a;
        value += w / expm1(c / temperature);
        reference += w / expm1(c / 5600.0);
    }
    return value / reference;
}

SAMPLE void sampleDisc(float *out, int index) {
    const double q = 0.25 + 0.75 * (index % width) / (width - 1);
    const double g = 0.4 + 1.1 * (index / width) / (height - 1);
    // q = r_ISCO/r. Thin-disc zero-torque flux, unit peak at q = (6/7)^2.
    constexpr double peak = 46656.0 / 823543.0;
    const double flux = q * q * q * (1.0 - sqrt(q)) / peak;
    const double power = flux * g * g * g * g;
    const double t = 4500.0 * sqrt(sqrt(power));
    const double r = t > 0 ? band(660, t) : 0;
    const double b = t > 0 ? band(440, t) : 0;
    const double green = t > 0 ? band(540, t) : 0;
    // Hue from the band ratios, peak intensity from bolometric transfer.
    const double gain = t > 0 ? power / fmax(r, fmax(green, b)) : 0;
    out[index * 4] = float(r * gain);
    out[index * 4 + 1] = float(green * gain);
    out[index * 4 + 2] = float(b * gain);
    out[index * 4 + 3] = float(power);
}

#ifndef CPU_ONLY
__global__ void render(float *pixels) {
    const int i = int(blockIdx.x * blockDim.x + threadIdx.x);
    if (i < count) sampleDisc(pixels, i);
}
#endif

int main(int argc, char **argv) {
    const uint32_t little = 1;
    if (argc != 2 || *reinterpret_cast<const unsigned char *>(&little) != 1) return 2;
    std::vector<float> data(4 * count);
#ifdef CPU_ONLY
    for (int i = 0; i < count; ++i) sampleDisc(data.data(), i);
#else
    float *pixels = nullptr;
    const size_t size = data.size() * sizeof(float);
    if (cudaMalloc(&pixels, size) != cudaSuccess) return 3;
    render<<<(count + 127) / 128, 128>>>(pixels);
    const bool ok = cudaGetLastError() == cudaSuccess &&
                    cudaMemcpy(data.data(), pixels, size, cudaMemcpyDeviceToHost) == cudaSuccess;
    if (cudaFree(pixels) != cudaSuccess || !ok) return 4;
#endif
    for (float x : data) if (!(x >= 0 && x <= 5.0625f)) return 5;
    FILE *file = std::fopen(argv[1], "wb");
    if (!file) return 6;
    const size_t written = std::fwrite(data.data(), sizeof(float), data.size(), file);
    return std::fclose(file) == 0 && written == data.size() ? 0 : 7;
}
