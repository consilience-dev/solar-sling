// Simulates one fuel explosion in air and writes it out as volumes, one per film frame.
// A MAC-grid smoke solver: MacCormack advection, multigrid pressure, burning fuel that
// heats, expands and leaves soot. Usage: sim <cells> <outdir> [frames]
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <initializer_list>
#include <string>
#include <vector>
using std::vector;

namespace tuning {
const float SIZE = 17.0f;         // metres across the cube
const float FPS = 24.0f;          // film frames a second
const float MAX_CFL = 4.5f;       // cells crossed in one step
const int MAX_SUBSTEPS = 8;
const float IGNITE = 0.16f;       // heat at which fuel catches
const float BURN = 7.0f;          // share of thin fuel burnt a second
const float RICH = 2.2f;          // thick fuel has no air and burns slower
const float HEAT = 2.1f;          // heat from a unit of fuel
const float SOOT = 1.5f;          // soot from a unit of fuel
const float EXPAND = 4.2f;        // growth from a unit of fuel
const float RADIATE = 1.15f;      // T^4 cooling
const float COOL = 0.36f;         // plain cooling
const float COVER = 0.45f;        // metres of soot that hold heat in
const float SKIN = 2.6f;          // how well they do
const float SKIN_MIN = 0.45f;     // cooling deep inside
const float SKIN_MAX = 6.0f;      // cooling at the skin
const float SKIN_FROM = 0.15f;    // seconds: all of it is hot until here
const float SKIN_BY = 0.75f;      // and the skin cools in full from here
const float SOOT_FADE = 0.16f;    // share of soot that thins away a second
const float SOOT_FADE_END = 1.9f; // by the last frame
const float CALM = 0.09f;         // share of the cube, at the walls, where air comes to rest
const float BUOY = 3.0f;
const float SWIRL = 0.8f;        // vorticity confinement
const float CHURN = 260.0f;        // small random pushes while it burns, m/s^2
const float CHURN_SIZE = 2.6f;    // of them to a metre
const float DRAG = 0.25f;
const float SOURCE_TIME = 0.10f;
const float SOURCE_SPEED = 34.0f;
const int LOBES = 26;
const unsigned SEED = 11;
}  // namespace tuning
using namespace tuning;

struct Field {
  int nx, ny, nz;
  vector<float> v;
  Field(int x = 0, int y = 0, int z = 0) : nx(x), ny(y), nz(z), v(size_t(x) * y * z, 0.f) {}
  size_t at(int i, int j, int k) const { return i + size_t(nx) * (j + size_t(ny) * k); }
  float &operator()(int i, int j, int k) { return v[at(i, j, k)]; }
  float operator()(int i, int j, int k) const { return v[at(i, j, k)]; }
  float sample(float x, float y, float z, float *lo = nullptr, float *hi = nullptr) const {
    x = std::clamp(x, 0.f, nx - 1.001f);
    y = std::clamp(y, 0.f, ny - 1.001f);
    z = std::clamp(z, 0.f, nz - 1.001f);
    int i = int(x), j = int(y), k = int(z);
    float a = x - i, b = y - j, c = z - k;
    const float *p = &v[at(i, j, k)];
    size_t Y = nx, Z = size_t(nx) * ny;
    float q[8] = {p[0], p[1], p[Y], p[Y + 1], p[Z], p[Z + 1], p[Z + Y], p[Z + Y + 1]};
    if (lo) {
      *lo = *std::min_element(q, q + 8);
      *hi = *std::max_element(q, q + 8);
    }
    float l0 = q[0] + a * (q[1] - q[0]), l1 = q[2] + a * (q[3] - q[2]);
    float l2 = q[4] + a * (q[5] - q[4]), l3 = q[6] + a * (q[7] - q[6]);
    float m0 = l0 + b * (l1 - l0), m1 = l2 + b * (l3 - l2);
    return m0 + c * (m1 - m0);
  }
};
#define EACH(F) \
  _Pragma("omp parallel for schedule(static)") for (int k = 0; k < (F).nz; k++) \
    for (int j = 0; j < (F).ny; j++) for (int i = 0; i < (F).nx; i++)

struct Vel { Field u, v, w; };
struct V3 { float x, y, z; };

// position in cells -> velocity in m/s
static V3 velAt(const Vel &V, float x, float y, float z) {
  return {V.u.sample(x, y - .5f, z - .5f), V.v.sample(x - .5f, y, z - .5f), V.w.sample(x - .5f, y - .5f, z)};
}

// Moves fields that sit at the same place in each cell, so they share one trace.
static void advect(std::initializer_list<Field *> qs, const Vel &V, float s, float ox, float oy, float oz) {
  const Field &g = **qs.begin();
  vector<V3> from(g.v.size()), to(g.v.size());
  auto trace = [&](float x, float y, float z, float d) {
    V3 a = velAt(V, x, y, z);
    V3 b = velAt(V, x - .5f * d * a.x, y - .5f * d * a.y, z - .5f * d * a.z);
    return V3{x - d * b.x - ox, y - d * b.y - oy, z - d * b.z - oz};
  };
  EACH(g) {
    size_t c = g.at(i, j, k);
    from[c] = trace(i + ox, j + oy, k + oz, s), to[c] = trace(i + ox, j + oy, k + oz, -s);
  }
  for (Field *q : qs) {
    Field f(q->nx, q->ny, q->nz), lo(f), hi(f), out(f);
    EACH(f) {
      size_t c = f.at(i, j, k);
      f.v[c] = q->sample(from[c].x, from[c].y, from[c].z, &lo.v[c], &hi.v[c]);
    }
    EACH(f) {
      size_t c = f.at(i, j, k);
      out.v[c] = std::clamp(f.v[c] + .5f * (q->v[c] - f.sample(to[c].x, to[c].y, to[c].z)), lo.v[c], hi.v[c]);
    }
    *q = std::move(out);
  }
}

// -- pressure: laplacian(p) = b, p = 0 on the walls, so the cell beyond a wall mirrors -p.
// Holding it on the wall itself keeps every level of the multigrid in agreement.
static float around(const Field &p, int i, int j, int k) {
  float s = 0;
  if (i) s += p(i - 1, j, k);
  if (i < p.nx - 1) s += p(i + 1, j, k);
  if (j) s += p(i, j - 1, k);
  if (j < p.ny - 1) s += p(i, j + 1, k);
  if (k) s += p(i, j, k - 1);
  if (k < p.nz - 1) s += p(i, j, k + 1);
  return s;
}
static float middle(const Field &p, int i, int j, int k) {
  return 6.f + !i + !j + !k + (i == p.nx - 1) + (j == p.ny - 1) + (k == p.nz - 1);
}
static void smooth(Field &p, const Field &b, int times) {
  for (int t = 0; t < times * 2; t++)
#pragma omp parallel for schedule(static)
    for (int k = 0; k < p.nz; k++)
      for (int j = 0; j < p.ny; j++)
        for (int i = (j + k + t) & 1; i < p.nx; i += 2) p(i, j, k) = (around(p, i, j, k) - b(i, j, k)) / middle(p, i, j, k);
}
static void cycle(Field &p, const Field &b) {
  if (p.nx <= 4) return smooth(p, b, 20);
  smooth(p, b, 2);
  Field cb(p.nx / 2, p.ny / 2, p.nz / 2), cp(p.nx / 2, p.ny / 2, p.nz / 2);
  EACH(cb) {
    float s = 0;
    for (int c = 0; c < 8; c++) {
      int x = 2 * i + (c & 1), y = 2 * j + (c >> 1 & 1), z = 2 * k + (c >> 2);
      s += b(x, y, z) - (around(p, x, y, z) - middle(p, x, y, z) * p(x, y, z));
    }
    cb(i, j, k) = s * .5f;  // mean of 8, times 4 for the wider cell
  }
  cycle(cp, cb);
  EACH(p) p(i, j, k) += cp.sample(i * .5f - .25f, j * .5f - .25f, k * .5f - .25f);
  smooth(p, b, 2);
}

static float hash(int x, int y, int z) {
  uint32_t h = x * 374761393u + y * 668265263u + z * 2147483647u + SEED * 1274126177u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return ((h ^ (h >> 16)) & 0xffffff) / float(0xffffff);
}
static float noise(float x, float y, float z) {
  int i = floorf(x), j = floorf(y), k = floorf(z);
  float a = x - i, b = y - j, c = z - k, s = 0;
  a = a * a * (3 - 2 * a), b = b * b * (3 - 2 * b), c = c * c * (3 - 2 * c);
  for (int q = 0; q < 8; q++) {
    int X = q & 1, Y = q >> 1 & 1, Z = q >> 2;
    s += hash(i + X, j + Y, k + Z) * (X ? a : 1 - a) * (Y ? b : 1 - b) * (Z ? c : 1 - c);
  }
  return s;
}
static float fbm(float x, float y, float z) {
  float s = 0, a = .5f;
  for (int o = 0; o < 5; o++, a *= .5f, x *= 2.03f, y *= 2.03f, z *= 2.03f) s += a * noise(x, y, z);
  return s;
}

int main(int argc, char **argv) {
  if (argc < 3) return fprintf(stderr, "sim <cells> <outdir> [frames]\n"), 1;
  const int N = atoi(argv[1]), FR = argc > 3 ? atoi(argv[3]) : 64;
  const std::string dir = argv[2];
  const float h = SIZE / N;
  Vel V{Field(N + 1, N, N), Field(N, N + 1, N), Field(N, N, N + 1)};
  Field T(N, N, N), F(N, N, N), S(N, N, N), P(N, N, N), D(N, N, N);
  struct Lobe { V3 d; float speed, size; };
  vector<Lobe> lobes;
  for (int l = 0; l < LOBES; l++) {
    float y = 1 - 2 * (l + .5f) / LOBES, a = l * 2.399963f + hash(l, 1, 0);
    y = std::clamp(y + .3f * (hash(l, 2, 0) - .5f), -1.f, 1.f);
    float r = sqrtf(1 - y * y);
    lobes.push_back({{r * cosf(a), y, r * sinf(a)}, .45f + .75f * hash(l, 3, 0), .24f + .26f * hash(l, 4, 0)});
  }
  const V3 C = {N * .5f, N * .42f, N * .5f};
  const int M = N / 4;
  float time = 0;
  for (int fr = 0; fr < FR; fr++) {
    float left = 1 / FPS;
    int steps = 0;
    float speed = 0;
    while (left > 1e-6f) {
      float m = 1e-3f;
#pragma omp parallel for reduction(max : m)
      for (size_t q = 0; q < V.u.v.size(); q++)
        m = std::max({m, fabsf(V.u.v[q]), fabsf(V.v.v[q]), fabsf(V.w.v[q])});
      float dt = std::min(left, std::max(MAX_CFL * h / std::max(m, time < SOURCE_TIME ? SOURCE_SPEED : 0.f), 1 / FPS / MAX_SUBSTEPS));
      left -= dt;
      steps++;
      speed = m;
      // the burst: fuel thrown out in lobes of uneven size and speed
      if (time < SOURCE_TIME) {
        float g = .35f + time * SOURCE_SPEED * .35f;
        EACH(T) {
          float x = (i + .5f - C.x) * h, y = (j + .5f - C.y) * h, z = (k + .5f - C.z) * h;
          if (x * x + y * y + z * z > 9) continue;
          float n = fbm(x * 3.1f + 9, y * 3.1f + 5, z * 3.1f + 7) - .5f;
          for (auto &l : lobes) {
            float dx = x - l.d.x * g * l.speed, dy = y - l.d.y * g * l.speed, dz = z - l.d.z * g * l.speed;
            float in = l.size - sqrtf(dx * dx + dy * dy + dz * dz) + n * .9f;
            if (in <= 0) continue;
            float a = std::min(1.f, in / .1f);
            F(i, j, k) = std::max(F(i, j, k), a * std::max(.15f, 1.0f + 5 * n));
            T(i, j, k) = std::max(T(i, j, k), a * (.9f + n));
            float sp = SOURCE_SPEED * l.speed * a, mix = .5f * a;
            V.u(i, j, k) += mix * (l.d.x * sp - V.u(i, j, k));
            V.v(i, j, k) += mix * (l.d.y * sp - V.v(i, j, k));
            V.w(i, j, k) += mix * (l.d.z * sp - V.w(i, j, k));
          }
        }
      }
      const float gone = time * FPS / FR, fade = SOOT_FADE + (SOOT_FADE_END - SOOT_FADE) * gone * gone * gone;
      const float skin = SKIN_MIN + (SKIN_MAX - SKIN_MIN) * std::clamp((time - SKIN_FROM) / (SKIN_BY - SKIN_FROM), 0.f, 1.f);
      // burn, cool, expand. Heat gets away at the skin, and is held in under thick soot
      Field cover(M, M, M);
      EACH(cover) {
        float q = 0;
        for (int z = 0; z < 4; z++) for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) q += S(4 * i + x, 4 * j + y, 4 * k + z);
        cover(i, j, k) = q / 64;
      }
      for (int t = 0, r = std::max(1, int(COVER / h / 4 / 1.5f + .5f)); t < r * r; t++) {
        Field was = cover;
        EACH(cover) cover(i, j, k) = (around(was, i, j, k) + was(i, j, k)) / 7;
      }
      EACH(T) {
        float &t = T(i, j, k), &f = F(i, j, k), &s = S(i, j, k), b = 0;
        if (t > IGNITE && f > 1e-4f) b = f * (1 - expf(-dt * BURN / (1 + RICH * f)));
        f -= b;
        s = (s + SOOT * b) * expf(-dt * fade);
        t += HEAT * b;
        float out = SKIN_MIN + (skin - SKIN_MIN) * expf(-SKIN * cover.sample((i + .5f) / 4 - .5f, (j + .5f) / 4 - .5f, (k + .5f) / 4 - .5f));
        t = t / powf(1 + 3 * out * RADIATE * dt * t * t * t, 1 / 3.f) * expf(-dt * COOL * out);
        D(i, j, k) = EXPAND * b / dt;
      }
      // lift and swirl
      Field cx(N, N, N), cy(N, N, N), cz(N, N, N), cm(N, N, N);
      auto cu = [&](int i, int j, int k) { return .5f * (V.u(i, j, k) + V.u(i + 1, j, k)); };
      auto cv = [&](int i, int j, int k) { return .5f * (V.v(i, j, k) + V.v(i, j + 1, k)); };
      auto cw = [&](int i, int j, int k) { return .5f * (V.w(i, j, k) + V.w(i, j, k + 1)); };
      EACH(T) {
        if (!i || !j || !k || i == N - 1 || j == N - 1 || k == N - 1) continue;
        float a = (cw(i, j + 1, k) - cw(i, j - 1, k) - cv(i, j, k + 1) + cv(i, j, k - 1)) / (2 * h);
        float b = (cu(i, j, k + 1) - cu(i, j, k - 1) - cw(i + 1, j, k) + cw(i - 1, j, k)) / (2 * h);
        float c = (cv(i + 1, j, k) - cv(i - 1, j, k) - cu(i, j + 1, k) + cu(i, j - 1, k)) / (2 * h);
        cx(i, j, k) = a, cy(i, j, k) = b, cz(i, j, k) = c, cm(i, j, k) = sqrtf(a * a + b * b + c * c);
      }
      Field fx(N, N, N), fy(N, N, N), fz(N, N, N);
      EACH(T) {
        fy(i, j, k) = BUOY * std::min(T(i, j, k), 1.2f);
        float churn = CHURN * std::min(1.f, F(i, j, k) * 2.5f) * std::min(1.f, T(i, j, k) * 2);
        if (churn > .5f) {
          float x = (i + .5f) * h * CHURN_SIZE, y = (j + .5f) * h * CHURN_SIZE, z = (k + .5f) * h * CHURN_SIZE, w = time * 5;
          fx(i, j, k) += churn * (fbm(x + w, y + 31, z) - .48f);
          fy(i, j, k) += churn * (fbm(x + 57, y + w, z + 13) - .48f);
          fz(i, j, k) += churn * (fbm(x, y + 71, z + 91 + w) - .48f);
        }
        if (!i || !j || !k || i == N - 1 || j == N - 1 || k == N - 1) continue;
        float gx = cm(i + 1, j, k) - cm(i - 1, j, k), gy = cm(i, j + 1, k) - cm(i, j - 1, k), gz = cm(i, j, k + 1) - cm(i, j, k - 1);
        float e = SWIRL * h * std::min(1.f, S(i, j, k) * 3) / (sqrtf(gx * gx + gy * gy + gz * gz) + 1e-3f);
        fx(i, j, k) += e * (gy * cz(i, j, k) - gz * cy(i, j, k)) * 4;
        fy(i, j, k) += e * (gz * cx(i, j, k) - gx * cz(i, j, k)) * 4;
        fz(i, j, k) += e * (gx * cy(i, j, k) - gy * cx(i, j, k)) * 4;
      }
      EACH(T) {
        float wall = std::min({i, j, k, N - 1 - i, N - 1 - j, N - 1 - k}) / (CALM * N);
        float drag = expf(-dt * (DRAG + 12 * std::max(0.f, 1 - wall)));
        if (i) V.u(i, j, k) = drag * (V.u(i, j, k) + dt * .5f * (fx(i, j, k) + fx(i - 1, j, k)));
        if (j) V.v(i, j, k) = drag * (V.v(i, j, k) + dt * .5f * (fy(i, j, k) + fy(i, j - 1, k)));
        if (k) V.w(i, j, k) = drag * (V.w(i, j, k) + dt * .5f * (fz(i, j, k) + fz(i, j, k - 1)));
      }
      // make the flow keep its volume, apart from the burning
      EACH(D) D(i, j, k) = h * (V.u(i + 1, j, k) - V.u(i, j, k) + V.v(i, j + 1, k) - V.v(i, j, k) + V.w(i, j, k + 1) - V.w(i, j, k) - h * D(i, j, k));
      for (int c = 0; c < 4; c++) cycle(P, D);
      auto pr = [&](int i, int j, int k) {
        bool out = i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N;
        float q = P(std::clamp(i, 0, N - 1), std::clamp(j, 0, N - 1), std::clamp(k, 0, N - 1));
        return out ? -q : q;
      };
      EACH(V.u) V.u(i, j, k) -= (pr(i, j, k) - pr(i - 1, j, k)) / h;
      EACH(V.v) V.v(i, j, k) -= (pr(i, j, k) - pr(i, j - 1, k)) / h;
      EACH(V.w) V.w(i, j, k) -= (pr(i, j, k) - pr(i, j, k - 1)) / h;
      float s = dt / h;
      Vel W = V;
      advect({&T, &F, &S}, V, s, .5f, .5f, .5f);
      advect({&W.u}, V, s, 0, .5f, .5f);
      advect({&W.v}, V, s, .5f, 0, .5f);
      advect({&W.w}, V, s, .5f, .5f, 0);
      V = std::move(W);
      time += dt;
    }
    // heat and soot as bytes on a square-root scale, flow at a quarter of the detail
    char name[512];
    snprintf(name, sizeof name, "%s/%03d.vol", dir.c_str(), fr);
    FILE *o = fopen(name, "wb");
    if (!o) return perror(name), 1;
    vector<uint8_t> bytes(T.v.size() * 2);
    float hot = 0, thick = 0;
#pragma omp parallel for reduction(max : hot, thick)
    for (size_t q = 0; q < T.v.size(); q++) {
      hot = std::max(hot, T.v[q]), thick = std::max(thick, S.v[q]);
      bytes[2 * q] = std::clamp(sqrtf(std::max(0.f, T.v[q] / 2)) * 255 + .5f, 0.f, 255.f);
      bytes[2 * q + 1] = std::clamp(sqrtf(std::max(0.f, (S.v[q] + .5f * F.v[q]) / 4)) * 255 + .5f, 0.f, 255.f);
    }
    vector<float> flow(size_t(M) * M * M * 3);
    for (int k = 0; k < M; k++) for (int j = 0; j < M; j++) for (int i = 0; i < M; i++) {
      V3 a = velAt(V, i * 4 + 2, j * 4 + 2, k * 4 + 2);
      float *f = &flow[3 * (i + size_t(M) * (j + size_t(M) * k))];
      f[0] = a.x / SIZE / FPS, f[1] = a.y / SIZE / FPS, f[2] = a.z / SIZE / FPS;
    }
    fwrite(&N, 4, 1, o);
    fwrite(bytes.data(), 1, bytes.size(), o);
    fwrite(flow.data(), 4, flow.size(), o);
    fclose(o);
    printf("frame %d steps %d fastest %.1f hottest %.2f thickest %.2f\n", fr, steps, speed, hot, thick);
    fflush(stdout);
  }
}
