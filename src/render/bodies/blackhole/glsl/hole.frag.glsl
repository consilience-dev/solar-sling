#include <common>
#include <noise>
#include <relativity>
#include <blackhole/trace>
#include <blackhole/disc>

uniform vec3 uCenter;
uniform float uScale;
uniform float uExtent;
uniform mat3 uToLocal;      // world to disc axes
uniform mat4 uToScreen;     // projection * view
uniform vec3 uForward;      // view direction of the camera, world space
uniform float uSpin;        // sideways drag of the shadow, horizon radii
uniform float uDetail;      // 0 = far version, 1 = traced light paths
uniform float uRing;        // photon ring brightness
uniform vec3 uRingColor;
uniform float uSource;      // 0 = none, 1 = screen, 2 = cube
uniform sampler2D uScreen;
uniform sampler2D uNow;     // the frame just before this hole, when uScreen holds only the sky
uniform bool uKeepNow;
uniform samplerCube uCube;
uniform float uDepth;       // distance of the scenery behind the hole, horizon radii
uniform float uFieldSeed;
uniform vec4 uOthers[OTHERS]; // other holes in the scene: centre and horizon radius, 0 = unused

in vec3 vApparent;
out vec4 outColor;

const float FAR_PLANE = 1e4;
const int CALM_TAPS = 8;
const float CALM_REACH = 4.0; // pixels, wider than a small star
#ifdef THICK
const float RING_COVER = 0.85;
#else
const float RING_COVER = 0.97;
#endif
const float SKY_K = 6000.0;

// Stars and thin haze for when nobody told us what is behind the hole.
vec3 builtinSky(vec3 d) {
  float haze = fbm(d * 2.3 + uFieldSeed, 3);
  vec3 color = mix(vec3(0.004, 0.003, 0.016), vec3(0.06, 0.018, 0.11), smoothstep(0.4, 0.8, haze));
  for (int i = 0; i < 2; i++) {
    float cells = i == 0 ? 26.0 : 11.0;
    vec3 q = d * cells + uFieldSeed;
    vec3 cell = floor(q);
    vec3 h = hash33(cell);
    float dist = length(fract(q) - 0.25 - 0.5 * h);
    float lum = hash31(cell + 9.1);
    vec3 tint = mix(vec3(1.0, 0.62, 0.36), vec3(0.55, 0.72, 1.0), hash31(cell + 3.7));
    color += tint * step(0.62, lum) * smoothstep(0.2, 0.0, dist) * (i == 0 ? 0.8 : 2.6) * lum * lum;
  }
  return color;
}

// Folds the picture at its borders, so light bent in from outside the frame still finds scenery.
vec3 screenAt(vec2 uv) {
  return textureLod(uScreen, 1.0 - abs(mod(uv, 2.0) - 1.0), 0.0).rgb;
}

// `dir` is where the light came from, `foot` the closest point of its outgoing straight line to the
// hole, both world space. `keep` fades the bending out toward the edge of the picture.
vec3 scenery(vec3 dir, vec3 foot, float keep, vec3 apparent) {
  if (uSource > 1.5) {
    vec3 d = normalize(mix(relUnaberrate(apparent), dir, keep));
    return relSurface(textureLod(uCube, vec3(-d.x, d.yz), 0.0).rgb, SKY_K, relDoppler(d));
  }
  if (uSource > 0.5) {
    vec2 here = gl_FragCoord.xy / vec2(textureSize(uScreen, 0));
    float ahead = max(dot(dir, uForward), 0.04);
    vec3 hit = uCenter + uScale * (foot + dir * (uDepth - dot(foot, uForward)) / ahead);
    vec4 clip = uToScreen * vec4(relWorldPosition(hit), 1.0);
    vec2 shift = 0.5 + 0.5 * clip.xy / max(clip.w, 1e-3) - here;
    float len = length(shift);
    shift *= 1.6 * tanh(len / 1.6) / max(len, 1e-5);
    return screenAt(here + shift * keep);
  }
  return builtinSky(dir);
}

// Total angle swept by a barely bent ray that starts at distance 1 / u0.
float weakSweep(float b, float u0) { return 3.14159265 - asin(min(b * u0, 1.0)) + 2.0 / b; }

// 1 where this hole rules the picture, 0 from the border with another hole onward. Each hole bends the
// scenery only on its own side, so a neighbour's horizon is always drawn where it really is.
float territory(float b, vec3 observer, vec3 d) {
  float own = 1.0;
  for (int i = 0; i < OTHERS; i++) {
    vec4 other = uOthers[i];
    if (other.w <= 0.0) continue;
    vec3 x = isOrthographic ? other.xyz - vApparent : other.xyz - observer;
    float theirs = length(cross(x, d)) / other.w;
    own *= smoothstep(1.0, 0.6, b / max(theirs, 1e-3));
  }
  return own;
}

struct Traced {
  vec4 gas;       // premultiplied
  float sweep;    // total angle, only for rays that escape
};

Traced traceRay(float b, float u0, float w0, vec3 e1, vec3 e2, float firstCrossing, float shipD) {
  Traced ray = Traced(vec4(0.0), weakSweep(b, u0));
  float h = sweepEstimate(b) / float(STEPS);
  float u = u0, w = w0, phi = 0.0;
  float crossing = firstCrossing;
  int crossings = 0;
#ifdef THICK
  float rise = e1.z; // sine of the height above the disc plane, seen from the hole
#endif
  for (int i = 0; i < STEPS; i++) {
    float k1 = bend(u);
    float k2 = bend(u + 0.5 * h * w);
    float k3 = bend(u + 0.5 * h * w + 0.25 * h * h * k1);
    float k4 = bend(u + h * w + 0.5 * h * h * k2);
    float un = u + h * w + h * h / 6.0 * (k1 + k2 + k3);
    float wn = w + h / 6.0 * (k1 + 2.0 * k2 + 2.0 * k3 + k4);

#ifdef THICK
    // Most of the path runs far above, below or outside the flow. Skip those steps whole.
    float riseNext = sin(phi + h) * e2.z + cos(phi + h) * e1.z;
    bool inFlow = max(u, un) * uOuter > 0.72 && ray.gas.a < 0.99 &&
                  (rise * riseNext < 0.0 || min(abs(rise), abs(riseNext)) < uFlowRise);
    rise = riseNext;
    if (inFlow) for (int j = 0; j < SUBSTEPS; j++) {
      vec2 ts = vec2(float(j), float(j) + 1.0) / float(SUBSTEPS);
      vec2 ends = vec2(sin(phi + ts.x * h), sin(phi + ts.y * h)) * e2.z +
                  vec2(cos(phi + ts.x * h), cos(phi + ts.y * h)) * e1.z;
      ends /= max(vec2(hermite(u, un, w * h, wn * h, ts.x), hermite(u, un, w * h, wn * h, ts.y)), 0.02);
      // Look at the gas where this stretch comes closest to the disc plane. That point moves smoothly
      // from pixel to pixel, so there is neither grain nor a seam between steps.
      float t = ends.x * ends.y < 0.0 ? ends.x / (ends.x - ends.y) : step(abs(ends.y), abs(ends.x));
      t = mix(ts.x, ts.y, t);
      float us = hermite(u, un, w * h, wn * h, t);
      if (us * uOuter < 0.72 || us > 0.97) continue;
      float ws = mix(w, wn, t);
      float a = phi + t * h;
      vec3 er = cos(a) * e1 + sin(a) * e2;
      vec3 ea = -sin(a) * e1 + cos(a) * e2;
      vec3 dir = normalize(-ws / sqrt(1.0 - us) * er + us * ea);
      float len = h / float(SUBSTEPS) * sqrt(us * us + ws * ws) / (us * us);
      vec4 s = thickFlow(er / us, ends, len, dir, shipD);
      float cover = 1.0 - exp(-s.a * len);
      ray.gas.rgb += (1.0 - ray.gas.a) * s.rgb * len;
      ray.gas.a += (1.0 - ray.gas.a) * cover;
    }
#else
    if (crossings < 2 && phi + h >= crossing) {
      float t = clamp((crossing - phi) / h, 0.0, 1.0);
      float us = hermite(u, un, w * h, wn * h, t);
      if (us > 0.0 && us < 0.99) {
        vec3 er = cos(crossing) * e1 + sin(crossing) * e2;
        vec3 ea = -sin(crossing) * e1 + cos(crossing) * e2;
        vec3 dir = normalize(-mix(w, wn, t) / sqrt(1.0 - us) * er + us * ea);
        ray.gas += (1.0 - ray.gas.a) * thinDisc(1.0 / us, er, dir, shipD, crossings == 0 ? 1.0 : 20.0);
      }
      crossing += 3.14159265;
      crossings++;
    }
#endif

    if (un > 1.0) break;
    if (un < 0.0) {
      float t = u / (u - un);
      float y = hermite(u, un, w * h, wn * h, t);
      t -= y * 0.01 / (hermite(u, un, w * h, wn * h, t + 0.01) - y);
      ray.sweep = phi + t * h;
      break;
    }
    u = un;
    w = wn;
    phi += h;
    ray.sweep = phi;
  }
  return ray;
}

// Far version: one crossing in closed form and the weak-field bend. Same gas, no steps.
Traced glance(float b, float u0, vec3 e1, vec3 e2, float crossing, float shipD) {
  Traced ray = Traced(vec4(0.0), weakSweep(b, u0));
  float r = crossingRadius(b, crossing);
  vec3 er = cos(crossing) * e1 + sin(crossing) * e2;
  vec3 ea = -sin(crossing) * e1 + cos(crossing) * e2;
  float inward = sqrt(max(1.0 / (b * b) - (1.0 - 1.0 / max(r, 1.01)) / (r * r), 0.0));
  vec3 dir = normalize(-(crossing < 1.5708 ? 1.0 : -1.0) * inward * er + ea / r);
  if (r > 1.05) ray.gas = thinDisc(r, er, dir, shipD, 1.0);
  return ray;
}

void main() {
  vec3 observer = uRelBeta == 0.0 ? cameraPosition : uRelCamPos;
  vec3 apparent = isOrthographic ? uForward : normalize(vApparent - observer);
  vec3 d = relUnaberrate(apparent);
  float shipD = relDopplerApparent(apparent);

  // The plane of this ray: e1 points at the observer, e2 the way the ray passes the hole.
  vec3 e1, e2;
  float u0, w0, facing;
  if (isOrthographic) {
    vec3 x = (vApparent - uCenter) / uScale;
    x -= d * dot(x, d);
    float len = max(length(x), 1e-4);
    e1 = -d;
    e2 = x / len;
    u0 = 0.0;
    w0 = 1.0 / len;
    facing = 1.0;
  } else {
    vec3 o = (observer - uCenter) / uScale;
    float dist = max(length(o), 1.6);
    e1 = normalize(o);
    facing = -dot(d, e1);
    vec3 x = d + facing * e1;
    float len = max(length(x), 1e-4);
    e2 = x / len;
    u0 = 1.0 / dist;
    w0 = u0 * facing / len;
  }
  float b = inversesqrt(max(w0 * w0 + u0 * u0 - u0 * u0 * u0, 1e-6));
  float px = max(fwidth(b), 1e-4);
  if (b > uExtent && uSource < 1.5) discard;

  e1 = uToLocal * e1;
  e2 = uToLocal * e2;
  // A spinning hole drags space along: light that travels with the spin passes closer, light
  // against it is caught from farther out. Exact to first order in spin for the shadow edge.
  float drag = -uSpin * uSense * cross(e1, e2).z;
  float q = b / SHADOW;
  float bs = max(b + drag * 2.0 * q * q / (1.0 + q * q * q * q), 0.02);
  if (facing > 0.0) w0 = sqrt(max(1.0 / (bs * bs) - u0 * u0 + u0 * u0 * u0, 0.0));
  else bs = max(b, SHADOW + 1.0);

  float crossing = atan(-e1.z, e2.z);
  if (crossing <= 0.0) crossing += 3.14159265;

  Traced ray;
  vec4 gas = vec4(0.0);
  float sweep = weakSweep(bs, u0);
  if (uDetail < 1.0) {
    ray = glance(bs, u0, e1, e2, crossing, shipD);
    gas = ray.gas;
  }
  if (uDetail > 0.0) {
    ray = traceRay(bs, u0, w0, e1, e2, crossing, shipD);
    gas = mix(gas, ray.gas, uDetail);
    sweep = mix(sweep, ray.sweep, uDetail);
  }

  float open = smoothstep(-0.75, 0.75, (bs - SHADOW) / px);
  float keep = (1.0 - smoothstep(0.62, 0.98, b / uExtent)) * territory(b, observer, d);
  vec3 out3 = cos(sweep) * e1 + sin(sweep) * e2;
  vec3 foot3 = b * (sin(sweep) * e1 - cos(sweep) * e2);
  vec3 dir = normalize(transpose(uToLocal) * out3);
  vec3 foot = transpose(uToLocal) * foot3;

  float behind = uSource > 0.5 ? keep : smoothstep(7.5, 3.4, b);
  vec3 sky = open > 0.0 && behind > 0.0 ? scenery(dir, foot, keep, apparent) * open : vec3(0.0);

  // Light that circled the hole. The traced picture holds the first turns, this adds the rest and
  // keeps the line at least a pixel wide.
  float width = max(0.045, 0.9 * px);
  float off = (bs - SHADOW - 0.6 * width) / width;
  float whirl = -uSense * cross(e1, e2).z;
  float ringD = 0.72 / (1.0 - 0.5 * whirl) * shipD;
  float halo = exp(-max(bs - SHADOW, 0.0) * 3.2) * open;
  float line = exp(-off * off) * min(1.0, 0.045 / width * 1.6) + 0.13 * halo;
  vec3 ring = uRing * uRingColor * line * pow(ringD, 3.0 * uRelBeam);

  if (uKeepNow && behind > 0.0) {
    // Zones, ships and planets drawn since the sky do not bend. Split them into light they added
    // and light they blocked, and apply both to the bent sky.
    ivec2 here = ivec2(gl_FragCoord.xy);
    ivec2 last = textureSize(uScreen, 0) - 1;
    vec3 plain = texelFetch(uScreen, here, 0).rgb;
    vec3 now = texelFetch(uNow, here, 0).rgb;
    // A star here has already been bent away, so its brightness says nothing about what covers this
    // pixel. Read the cover from the darkest covered sky close by instead.
    vec3 calm = plain;
    vec3 calmNow = now;
    for (int i = 0; i < CALM_TAPS && now != plain; i++) {
      float turn = 6.2831853 * float(i) / float(CALM_TAPS);
      ivec2 near = clamp(here + ivec2(round(CALM_REACH * vec2(cos(turn), sin(turn)))), ivec2(0), last);
      vec3 tap = texelFetch(uScreen, near, 0).rgb;
      vec3 tapNow = texelFetch(uNow, near, 0).rgb;
      if (tapNow != tap && dot(tap, vec3(1.0)) < dot(calm, vec3(1.0))) {
        calm = tap;
        calmNow = tapNow;
      }
    }
    const float DIM = 1e-3;
    float star = smoothstep(1.3, 2.0, (dot(plain, vec3(1.0)) + DIM) / (dot(calm, vec3(1.0)) + DIM));
    plain = mix(plain, calm, star);
    now = mix(now, calmNow, star);
    sky = sky * min((now + DIM) / (plain + DIM), 1.0) + max(now - plain, 0.0) * open;
  }

  vec3 color = gas.rgb + (1.0 - gas.a) * (sky * behind) + (1.0 - RING_COVER * gas.a) * ring;
  float alpha = max(gas.a, behind);
  outColor = vec4(min(color, 2000.0), alpha);
}
