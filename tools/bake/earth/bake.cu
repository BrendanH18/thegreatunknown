// tgu-earth-transport-v1. SI Earth profile and table coordinates as in
// src/planet/scattering/tables.ts. Double keeps sub-metre chord residuals.
// All parallel passes write independent cells, with barriers between orders.
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <vector>
#ifdef CPU_ONLY
#define CELL
#else
#include <cuda_runtime.h>
#define CELL __device__
#endif

constexpr int W = 192, H = 96, D = 64, E = 32, N = 256;
constexpr double R = 6371008.4, top = 120000, pi = 3.141592653589793;
struct RGB { double v[3]; };
struct Field {
    RGB beam[W*H], first[D*E], sky[D*E];
    uint8_t cloud[N*N*4];
};
CELL double sq(double x) { return x*x; }
CELL double unit(double x) { return fmax(0., fmin(1., x)); }
CELL double ramp(double x) { x = unit(x); return x*x*(3-2*x); }
CELL double horizon(double h) { return -sqrt(h*(2*R+h))/(R+h); }
CELL double gas(int c) { return c == 0 ? 5.802e-6 : c == 1 ? 13.558e-6 : 33.1e-6; }
CELL double ozone(int c) { return c == 0 ? 0.65e-6 : c == 1 ? 1.881e-6 : 0.085e-6; }

CELL RGB beam(int index) {
    double h = top*sq(double(index/W)/(H-1)), low = horizon(h);
    double u = double(index%W)/(W-1), b = (R+h)*(low+(1-low)*u*(u+0.1)/1.1);
    constexpr int steps = 768;
    double ds = (sqrt(b*b+(top-h)*(2*R+h+top))-b)/steps;
    double air = 0, dust = 0, o3 = 0;
    for (int i=0; i<steps; ++i) {
        double d = ds*(i+0.5), z = fmax(0., sqrt(sq(R+h)+d*(d+2*b))-R);
        air += exp(-z/8500);
        dust += exp(-z/1200);
        o3 += fmax(0., 1-fabs(z-25000)/15000);
    }
    RGB t;
    for (int c=0; c<3; ++c)
        t.v[c] = exp(-ds*(air*gas(c)+dust*4.44e-6+o3*ozone(c)));
    return t;
}

CELL double lerp1(double a, double b, double t) { return a+(b-a)*t; }
CELL RGB sampleGrid(const RGB* grid, int w, int h, double u, double v) {
    double x = unit(u)*(w-1), y = unit(v)*(h-1);
    int i = int(fmin(x, w-2.)), j = int(fmin(y, h-2.));
    const RGB *p = grid+j*w+i;
    RGB out;
    for (int c=0; c<3; ++c)
        out.v[c] = lerp1(lerp1(p[0].v[c], p[1].v[c], x-i),
                         lerp1(p[w].v[c], p[w+1].v[c], x-i), y-j);
    return out;
}

// Hemispheric angular quadrature split at the solid planet. Squared
// spacing resolves low-elevation twilight. Transport the angular mean of
// the first solve again as an isotropic incident field (no ground bounce).
CELL RGB diffuse(int index, const RGB* direct, const RGB* previous) {
    constexpr int n = 16, steps = 64;
    double h = top*sq(double(index/D)/(E-1)), r = R+h, low = horizon(h);
    double a = 2.*(index%D)/(D-1)-1, mu = a*fabs(a);
    RGB source{}, feedback{};
    for (int i=0; i<n; ++i) {
        double s = 2.*(i+0.5)/n-1, width = s<0 ? 1+low : 1-low;
        double weight = 2*fabs(s)*width/(n*n);
        double v = low+s*fabs(s)*width, b = v*r;
        double end = (s<0 ? -sqrt(b*b-h*(r+R)) : sqrt(b*b+(top-h)*(r+R+top)))-b;
        for (int j=0; j<n; ++j) {
            double angle = mu*v+sqrt((1-mu*mu)*(1-v*v))*cos(pi*(j+0.5)/n);
            double ray = 3*(1+sq(angle))/(16*pi);
            double mie = 0.36/(4*pi*pow(1.64-1.6*angle, 1.5));
            RGB tr{{1,1,1}};
            for (int k=0; k<steps; ++k) {
                double ds = end/steps, d = ds*(k+0.5);
                double z = fmax(0., sqrt(r*r+d*(d+2*b))-R);
                double solar = (r*mu+d*angle)/(R+z), cut = horizon(z);
                double x = sqrt(1.1*fmax(0., solar-cut)/(1-cut)+0.0025)-0.05;
                double y = sqrt(z/top);
                RGB sun = sampleGrid(direct,W,H,x,y), sky{};
                double lit = ramp(0.5+0.5*(solar-cut)*(R+z)/(R*0.00465047));
                if (previous)
                    sky = sampleGrid(previous,D,E,0.5+copysign(0.5*sqrt(fabs(solar)),solar),y);
                double air = exp(-z/8500), dust = 4.44e-6*exp(-z/1200);
                double o3 = fmax(0.,1-fabs(z-25000)/15000);
                for (int c=0; c<3; ++c) {
                    double g = gas(c)*air, ext = g+dust+o3*ozone(c), t = exp(-ds*ext);
                    double scatter = g+dust*0.9, w = weight*tr.v[c]*(1-t)/ext;
                    source.v[c] += w*((g*ray+dust*0.9*mie)*sun.v[c]*lit+scatter*sky.v[c]);
                    feedback.v[c] += w*scatter;
                    tr.v[c] *= t;
                }
            }
        }
    }
    if (!previous)
        for (int c=0; c<3; ++c) source.v[c] /= 1-feedback.v[c];
    return source;
}

// Periodic lattice hash (no random stream). Shear with height and erode
// an advected column with progressively finer independent condensate.
CELL double lattice(int x, int y, int z, int period) {
    uint32_t h = uint32_t(x & (period-1))*1597334677u ^
                 uint32_t(y & (period-1))*3812015801u ^ uint32_t(z)*2798796415u;
    h = (h^(h>>16))*2246822519u;
    return double(h^(h>>13))/2147483648.-1;
}
CELL double noise(double x, double y, double z, int period) {
    x *= period; y *= period;
    int i = int(floor(x)), j = int(floor(y)), k = int(floor(z));
    double u = ramp(x-i), v = ramp(y-j), w = ramp(z-k), planes[2];
    for (int m=0; m<2; ++m)
        planes[m] = lerp1(lerp1(lattice(i,j,k+m,period), lattice(i+1,j,k+m,period), u),
                          lerp1(lattice(i,j+1,k+m,period), lattice(i+1,j+1,k+m,period), u), v);
    return lerp1(planes[0], planes[1], w);
}
CELL void column(int index, uint8_t* out) {
    double x = (index%N+0.5)/N, y = (index/N+0.5)/N;
    double curl = 0.052*noise(x,y,41.,8)+0.014*noise(x,y,8.,32);
    for (int layer=0; layer<4; ++layer) {
        double optical = 0;
        for (int i=0; i<12; ++i) {
            double z = (layer+(i+0.5)/12)/4;
            double u = x+curl+0.035*z*z, v = y-0.57*curl+0.013*z;
            double cell = noise(u,v,1.7*z,8)+0.67*noise(u,v,3*z+7,16)
                        +0.46*noise(u,v,5*z+2,32)+0.34*noise(u,v,8*z,64)
                        +0.22*noise(u,v,13*z,128);
            optical += ramp(0.5+0.74*cell);
        }
        // Encode one minus Beer transmittance for unit reference depth.
        out[4*index+layer] = uint8_t(255*(1-exp(-optical/12))+0.5);
    }
}

CELL void solve(Field* f, int pass, int i) {
    if (pass == 0) f->beam[i] = beam(i);
    else if (pass == 1) f->first[i] = diffuse(i,f->beam,nullptr);
    else if (pass == 2) f->sky[i] = diffuse(i,f->beam,f->first);
    else column(i,f->cloud);
}
#ifndef CPU_ONLY
__global__ void kernel(Field* f, int pass, int count) {
    int i = blockIdx.x*blockDim.x+threadIdx.x;
    if (i<count) solve(f,pass,i);
}
#endif

int main(int argc, char** argv) {
    if (argc!=2) return 1;
    Field* f;
#ifdef CPU_ONLY
    f = new Field;
#else
    if (cudaMallocManaged(&f,sizeof(Field)) != cudaSuccess) return 2;
#endif
    int sizes[] = {W*H,D*E,D*E,N*N};
    for (int p=0; p<4; ++p) {
#ifdef CPU_ONLY
        for (int i=0; i<sizes[p]; ++i) solve(f,p,i);
#else
        kernel<<<(sizes[p]+127)/128,128>>>(f,p,sizes[p]);
        if (cudaGetLastError()!=cudaSuccess || cudaDeviceSynchronize()!=cudaSuccess) return 3;
#endif
    }
    std::vector<uint8_t> data{'T','G','U','E',1,0,0,0};
    auto put = [&](int x) { data.push_back(x&255); data.push_back(x>>8); };
    for (int x : {W,H,D,E,N,N}) put(x);
    for (int i=0; i<W*H+D*E; ++i) {
        RGB t = i<W*H ? f->beam[i] : f->sky[i-W*H];
        for (double x : t.v) {
            if (!(x>=0 && x<=1)) return 4;
            int exponent = 0;
            std::frexp(x,&exponent);
            int e = x == 0 || exponent < -13 ? 0 : exponent+13;
            put((e<<10)+int(std::ldexp(x,24-e)+0.5));
        }
        put(0);
    }
    data.insert(data.end(),f->cloud,f->cloud+N*N*4);
#ifdef CPU_ONLY
    delete f;
#else
    if (cudaFree(f)!=cudaSuccess) return 5;
#endif
    uint32_t crc = 0xffffffffu;
    for (uint8_t byte : data) {
        crc ^= byte;
        for (int j=0; j<8; ++j) crc = (crc>>1)^((crc&1) ? 0xedb88320u : 0u);
    }
    crc ^= 0xffffffffu;
    put(crc&65535); put(crc>>16);
    FILE* file = std::fopen(argv[1],"wb");
    if (!file) return 6;
    bool ok = std::fwrite(data.data(),1,data.size(),file)==data.size();
    return std::fclose(file)==0 && ok ? 0 : 7;
}
