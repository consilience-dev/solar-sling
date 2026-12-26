// Films the volumes from sim.cpp: one camera, one size of frame, three pictures per frame.
//  fire  RGB  the light the fire gives off, after the soot in front of it, sqrt(x/(1+x))
//  smoke RGB  R how solid it is, G the key light it catches, B the light from all round,
//             both already times R
//  flow  RGB  where each part of the picture moves by the next frame, .5 is still
// Usage: film <voldir> <outdir> <pixels> <first> <last> [step]
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
using std::vector;

namespace tuning {
const float DISTANCE = 2.6f;    // camera, in cubes from the centre
const float VIEW = 1.00f;       // cubes across the picture at the centre
const float THICK = 26.0f;      // how fast soot hides things
const float GLOW = 30.0f;       // brightness of hot soot
const float KELVIN = 1750.0f;   // temperature at heat 1
const float KELVIN_REF = 1900.0f;
const float WAVES[3] = {.615f, .545f, .460f};
const float SCATTER = 0.12f;    // fire light caught by the smoke round it
const float KEY[3] = {-.45f, .80f, .40f};
const float FLOW_RANGE = 0.06f; // of the picture, at the ends of the scale
}  // namespace tuning
using namespace tuning;

struct Vol {
  int n = 0;
  vector<float> v;
  void size(int m) { n = m, v.assign(size_t(m) * m * m, 0.f); }
  float &operator()(int i, int j, int k) { return v[i + size_t(n) * (j + size_t(n) * k)]; }
  // x,y,z in 0..1; also reads any volume of the same layout
  float at(float x, float y, float z) const {
    x = std::clamp(x * n - .5f, 0.f, n - 1.001f), y = std::clamp(y * n - .5f, 0.f, n - 1.001f), z = std::clamp(z * n - .5f, 0.f, n - 1.001f);
    int i = x, j = y, k = z;
    float a = x - i, b = y - j, c = z - k;
    const float *p = &v[i + size_t(n) * (j + size_t(n) * k)];
    size_t Y = n, Z = size_t(n) * n;
    auto l = [&](const float *q) { return q[0] + a * (q[1] - q[0]); };
    float m0 = l(p) + b * (l(p + Y) - l(p)), m1 = l(p + Z) + b * (l(p + Z + Y) - l(p + Z));
    return m0 + c * (m1 - m0);
  }
};

static void blur(Vol &a, int r) {
  int n = a.n;
  size_t st[3] = {1, size_t(n), size_t(n) * n};
  for (int pass = 0; pass < 2; pass++)
    for (int ax = 0; ax < 3; ax++) {
      size_t s = st[ax], p = st[(ax + 1) % 3], q = st[(ax + 2) % 3];
#pragma omp parallel for
      for (int u = 0; u < n; u++) {
        vector<float> line(n);
        for (int w = 0; w < n; w++) {
          float *d = &a.v[u * p + w * q], sum = 0;
          for (int i = 0; i < n; i++) line[i] = d[i * s];
          for (int i = -r; i <= r; i++) sum += i >= 0 && i < n ? line[i] : 0;
          for (int i = 0; i < n; i++) {
            d[i * s] = sum / (2 * r + 1);
            if (i - r >= 0) sum -= line[i - r];
            if (i + r + 1 < n) sum += line[i + r + 1];
          }
        }
      }
    }
}

// Takes out ripples that are one cell wide, which would show as a weave up close.
static void soften(Vol &a) {
  int n = a.n;
  size_t st[3] = {1, size_t(n), size_t(n) * n};
  for (size_t s : st) {
    vector<float> was = a.v;
#pragma omp parallel for
    for (size_t q = s; q < was.size() - s; q++) a.v[q] = .25f * (was[q - s] + 2 * was[q] + was[q + s]);
  }
}

static void glow(float t, float *c) {
  float K = t * KELVIN;
  for (int w = 0; w < 3; w++)
    c[w] = K < 500 ? 0 : powf(.6f / WAVES[w], 5) * expf(14388 / WAVES[w] * (1 / KELVIN_REF - 1 / K)) * expf(14388 / KELVIN_REF * (1 / .6f - 1 / WAVES[w]));
}

int main(int argc, char **argv) {
  if (argc < 6) return fprintf(stderr, "film <voldir> <outdir> <pixels> <first> <last> [step]\n"), 1;
  const int W = atoi(argv[3]), first = atoi(argv[4]), last = atoi(argv[5]), by = argc > 6 ? atoi(argv[6]) : 1;
  float kl = sqrtf(KEY[0] * KEY[0] + KEY[1] * KEY[1] + KEY[2] * KEY[2]);
  float L[3] = {KEY[0] / kl, KEY[1] / kl, KEY[2] / kl};
  static float ramp[1024][3];
  for (int i = 0; i < 1024; i++) glow(i / 1023.f * 2, ramp[i]);
  for (int fr = first; fr <= last; fr += by) {
    char name[512];
    snprintf(name, sizeof name, "%s/%03d.vol", argv[1], fr);
    FILE *f = fopen(name, "rb");
    int N;
    if (!f || fread(&N, 4, 1, f) != 1) return perror(name), 1;
    size_t cells = size_t(N) * N * N;
    vector<uint8_t> raw(cells * 2);
    const int M = N / 4;
    vector<float> fl(size_t(M) * M * M * 3);
    if (fread(raw.data(), 1, raw.size(), f) != raw.size() || fread(fl.data(), 4, fl.size(), f) != fl.size()) return fprintf(stderr, "short %s\n", name), 1;
    fclose(f);
    Vol T, S;
    T.size(N), S.size(N);
#pragma omp parallel for
    for (size_t q = 0; q < cells; q++) {
      float a = raw[2 * q] / 255.f, b = raw[2 * q + 1] / 255.f;
      T.v[q] = a * a * 2, S.v[q] = b * b * 4;
    }
    soften(T), soften(S);
    // half-size volumes for light: soot, and the glow in three colours
    const int H = N / 2;
    Vol s2, e2[3], shade, sky, flow[3];
    s2.size(H), shade.size(H), sky.size(H);
    for (auto &e : e2) e.size(H);
#pragma omp parallel for
    for (int k = 0; k < H; k++) for (int j = 0; j < H; j++) for (int i = 0; i < H; i++) for (int c = 0; c < 8; c++) {
      int x = 2 * i + (c & 1), y = 2 * j + (c >> 1 & 1), z = 2 * k + (c >> 2);
      float s = S(x, y, z) / 8, t = T(x, y, z);
      s2(i, j, k) += s;
      const float *r = ramp[std::min(1023, int(t * 511.5f))];
      for (int w = 0; w < 3; w++) e2[w](i, j, k) += s * r[w];
    }
#pragma omp parallel for schedule(dynamic)
    for (int k = 0; k < H; k++) for (int j = 0; j < H; j++) for (int i = 0; i < H; i++) {
      float x = (i + .5f) / H, y = (j + .5f) / H, z = (k + .5f) / H, d = 0, u = 0;
      const float st = 1.5f / H;
      for (float a = st; a < .6f; a += st) d += s2.at(x + L[0] * a, y + L[1] * a, z + L[2] * a) * st;
      for (float a = 3 * st; a < .3f; a += 3 * st)
        u += (s2.at(x, y + a, z) + s2.at(x + a, y, z) + s2.at(x - a, y, z) + s2.at(x, y, z + a) + s2.at(x, y - a, z)) * .2f * 3 * st;
      shade(i, j, k) = .75f * expf(-d * THICK * .55f) + .25f * expf(-d * THICK * .12f);
      sky(i, j, k) = expf(-u * THICK * .3f);
    }
    for (auto &e : e2) {
      Vol wide = e;
      blur(e, std::max(1, H / 40));
      blur(wide, H / 12);
      for (size_t q = 0; q < e.v.size(); q++) e.v[q] = .5f * e.v[q] + 1.5f * wide.v[q];
    }
    for (int c = 0; c < 3; c++) {
      flow[c].size(M);
      for (size_t q = 0; q < flow[c].v.size(); q++) flow[c].v[q] = fl[3 * q + c];
    }
    vector<uint8_t> fire(size_t(W) * W * 3), smoke(fire.size()), move(fire.size());
    const float st = .75f / N;
#pragma omp parallel for schedule(dynamic, 4)
    for (int py = 0; py < W; py++) for (int px = 0; px < W; px++) {
      float sx = ((px + .5f) / W - .5f) * VIEW, sy = (.5f - (py + .5f) / W) * VIEW;
      float len = sqrtf(sx * sx + sy * sy + DISTANCE * DISTANCE);
      float dx = sx / len, dy = sy / len, dz = -DISTANCE / len;
      float tr = 1, E[3] = {0, 0, 0}, key = 0, amb = 0, mx = 0, my = 0, mw = 1e-5f;
      float jitter = fmodf(52.9829189f * fmodf(.06711056f * px + .00583715f * py, 1.f), 1.f);
      for (float a = DISTANCE - .75f + jitter * st; a < DISTANCE + .9f && tr > .004f; a += st) {
        float x = .5f + dx * a, y = .5f + dy * a, z = .5f + DISTANCE + dz * a;
        if (x < 0 || y < 0 || z < 0 || x > 1 || y > 1 || z > 1) continue;
        float s = S.at(x, y, z);
        if (s < .002f) continue;
        // fade before the walls of the cube so that no edge is cut
        float edge = std::min({x, y, z, 1 - x, 1 - y, 1 - z});
        s *= std::min(1.f, edge * 14);
        float o = 1 - expf(-s * THICK * st), t = T.at(x, y, z);
        const float *r = ramp[std::min(1023, int(t * 511.5f))];
        for (int w = 0; w < 3; w++) E[w] += tr * (s * r[w] * GLOW * st + o * SCATTER * e2[w].at(x, y, z));
        key += tr * o * shade.at(x, y, z), amb += tr * o * sky.at(x, y, z);
        float g = tr * o, back = DISTANCE / (dz * a);
        mx += g * flow[0].at(x, y, z) * -back, my += g * flow[1].at(x, y, z) * -back, mw += g;
        tr *= 1 - o;
      }
      size_t q = 3 * (px + size_t(W) * py);
      float al = 1 - tr, dith = jitter;
      auto put = [&](float v) { return uint8_t(std::clamp(v * 255 + dith, 0.f, 255.f)); };
      for (int w = 0; w < 3; w++) fire[q + w] = put(sqrtf(std::max(0.f, E[w]) / (1 + std::max(0.f, E[w]))));
      smoke[q] = put(al), smoke[q + 1] = put(key), smoke[q + 2] = put(amb);
      move[q] = put(.5f + .5f * std::clamp(mx / mw / VIEW / FLOW_RANGE, -1.f, 1.f));
      move[q + 1] = put(.5f - .5f * std::clamp(my / mw / VIEW / FLOW_RANGE, -1.f, 1.f));
      move[q + 2] = 0;
    }
    auto save = [&](const char *kind, const vector<uint8_t> &d) {
      snprintf(name, sizeof name, "%s/%s-%03d.ppm", argv[2], kind, fr);
      FILE *o = fopen(name, "wb");
      if (!o) { perror(name); exit(1); }
      fprintf(o, "P6 %d %d 255\n", W, W);
      fwrite(d.data(), 1, d.size(), o);
      fclose(o);
    };
    save("fire", fire), save("smoke", smoke), save("flow", move);
  }
}
