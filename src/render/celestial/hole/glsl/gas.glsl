// The gas of the disc. Every thread keeps its own ring and goes round at its own speed, as fast as gravity there wants
// it, while all of them drift inward. So the inner gas laps the outer for ever and the picture never has to begin anew.
uniform sampler2D uThreads;       // one row for each thread: brightness round the ring, in four finenesses
uniform float uDrift[OCTAVES];    // how far the rows of each fineness have come in, wrapped
uniform ivec2 uEffort;             // finenesses drawn, and pieces of a ray through the disc
uniform float uLaps;              // angle of a thread = uLaps * r^-1.5
#ifdef PAIR
vec3 uIn, uMid, uOut;             // those of the hole at hand
#else
uniform vec3 uIn;
uniform vec3 uMid;
uniform vec3 uOut;
#endif
uniform vec4 uGas;                // inner edge, outer edge, height over radius, how far the thin veil reaches
uniform float uVeil;
uniform float uClock;
uniform vec2 uGrade;               // how bright the gas is, and how strong its colours are

const float ROW_COUNT = 256.0;
const float PITCH[6] = float[](2.4, 8.0, 19.0, 44.0, 101.0, 233.0);

// One fineness: `lr` is ln r, `turn` the angle in turns.
vec4 rings(int i, float lr, float turn) {
  float v = lr * PITCH[i] + uDrift[i];
  float j = floor(v), f = v - j;
  f = f * f * (3.0 - 2.0 * f);
  vec2 r = exp((vec2(j, j + 1.0) - uDrift[i]) / PITCH[i]);
  vec2 lap = uLaps / (r * sqrt(r)) / 6.2831853;
  vec2 y = (mod(vec2(j, j + 1.0) + float(i) * 43.0, ROW_COUNT) + 0.5) / ROW_COUNT;
  return mix(textureLod(uThreads, vec2(fract(turn - lap.x), y.x), 0.0),
             textureLod(uThreads, vec2(fract(turn - lap.y), y.y), 0.0), f);
}

// x = fine threads, y = broad clumps, both round 0. `blur` is the width in r that one sample stands for.
vec2 pattern(float r, float turn, float blur) {
  float lr = log(r);
  vec4 broad = rings(0, lr, turn);
  float clumps = 0.40 * broad.r + 0.24 * broad.g;
  // The clumps push the threads in and out a little, or they would be true circles.
  lr += 0.035 * broad.b / (1.0 + 0.1 * r);
  float fine = 0.0, all = 0.0, w = 1.0;
  for (int i = 1; i < OCTAVES; i++) {
    if (i >= uEffort.x) break;
    // The veil beyond the disc is too faint for the finest threads to show.
    float seen = i > 3 && r > uGas.y ? 0.0 : 1.0 - smoothstep(0.45, 1.3, blur * PITCH[i] / r);
    if (seen > 0.0) {
      vec4 t = rings(i, lr, turn);
      fine += w * seen * (i == 1 ? t.g : i == 2 ? t.b : t.a);
    }
    all += w;
    w *= 0.95;
  }
  return vec2(1.35 * fine / all, clumps);
}

// Normal curve summed up from the middle.
float gaussSum(float x) {
  float s = x * x;
  return sign(x) * sqrt(1.0 - exp(-s * (1.2732 + 0.147 * s) / (1.0 + 0.147 * s)));
}

// Gas between two points of a ray: light and what it hides. The height is summed exactly, so few pieces do.
vec4 gasBetween(vec3 a, vec3 b, float turnSense, float foot) {
  vec3 way = b - a;
  float len = length(way);
  // Where the ray is nearest to the middle of the disc says best what gas it meets.
  float t = clamp(-a.z / (abs(way.z) > 1e-5 ? way.z : 1e-5), 0.0, 1.0);
  t = mix(0.5, t, 0.8);
  vec3 p = a + way * t;
  float r = length(p.xy);
  float tall = uGas.z * r + 0.012;
  vec2 h = vec2(a.z, b.z) / tall;
  if (min(abs(h.x), abs(h.y)) > 2.6 && h.x * h.y > 0.0 || r < uGas.x * 0.75) return vec4(0.0);
  float body = abs(h.y - h.x) < 0.02 ? exp(-h.x * h.x) : 0.886227 * (gaussSum(h.y) - gaussSum(h.x)) / (h.y - h.x);
  // Only as much of the piece as lies in the gas blurs it.
  float span = abs(length(b.xy) - length(a.xy)) * min(1.0, 1.6 / max(abs(h.y - h.x), 1e-3));
  float turn = turnSense * atan(p.y, p.x) / 6.2831853;
  vec2 c = pattern(r, turn, foot + 0.4 * span);
  vec3 dir = way / max(len, 1e-6);
  vec3 runs = turnSense * vec3(-p.y, p.x, 0.0) / r;
  float side = 1.0 - 0.34 * dot(runs, dir);

  float edge = smoothstep(uGas.x * 0.86, uGas.x * 1.12, r + 0.35 * c.x) *
               smoothstep(uGas.y, uGas.y * 0.42, r + 1.6 * c.y + 1.2 * c.x);
  float dense = body * edge * clamp(0.36 + 3.2 * c.x + 1.5 * c.y, 0.0, 2.0);
  float warm = pow(uGas.x / r, 1.7);
  float middle = uGas.x * 1.77;
  vec3 hue = r < middle ? mix(uIn, uMid, smoothstep(uGas.x, middle, r)) : mix(uMid, uOut, smoothstep(middle, uGas.y * 0.85, r));
  vec3 glow = hue * (0.10 + 2.6 * warm) * (0.12 + 1.9 * clamp(0.42 + 3.0 * c.x + 0.8 * c.y, 0.0, 1.9)) * side * side;
  // Seen along its edge the disc has a lane of dust in the middle of its height, and grain, or it would be a smooth bar.
  float graze = 1.0 - smoothstep(0.03, 0.16, abs(dir.z));
  if (graze > 0.0) {
    float high = clamp(0.5 * (h.x + h.y), -3.0, 3.0);
    vec4 dust = textureLod(uThreads, vec2(fract(3.0 * turn - 0.07 * uClock), 0.5 + 0.045 * high), 0.0);
    // It all turns as one, for a ray along the disc goes through too many threads to show each.
    float lane = exp(-5.0 * (high + 0.5 * dust.r) * (high + 0.5 * dust.r)) * smoothstep(1.2, 2.2, r / uGas.x);
    glow *= mix(1.0, (1.0 - 0.8 * lane) * clamp(1.0 + 1.6 * dust.g + 1.2 * dust.b, 0.3, 1.8), graze);
  }
  glow = uGrade.x * max(mix(vec3(dot(glow, vec3(0.2126, 0.7152, 0.0722))), glow, uGrade.y), 0.0);
  float cover = 1.0 - exp(-dense * len * 5.0 / (0.3 + 0.10 * r));
  vec4 sum = vec4(cover * glow * 1.15, 0.80 * cover);

  // Beyond the bright disc a thin veil of cold gas goes on toward the eye. It shows that the disc lies in depth.
  float far = smoothstep(uGas.y * 0.45, uGas.y * 0.8, r) * smoothstep(uGas.w, uGas.w * 0.45, r + 5.0 * c.y);
  if (uVeil * far > 0.0) {
    float wisps = clamp(0.22 + 2.4 * c.x + 1.3 * c.y, 0.0, 1.5);
    float thin = 1.0 - exp(-uVeil * body * far * wisps * len * 1.1 / (0.3 + 0.10 * r));
    sum.rgb += (1.0 - sum.a) * thin * uOut * (0.10 + 1.5 * warm) * side;
    sum.a += (1.0 - sum.a) * 0.6 * thin;
  }
  return sum;
}
