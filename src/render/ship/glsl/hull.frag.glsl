precision highp float;
#include <ship-common>
uniform float uTime;
uniform vec4 uLightDir[4]; // world direction, weight (weights sum to 1)
uniform vec3 uLightColor[4];
uniform mat3 uBody; // ship local to world
uniform float uChase;
uniform float uThrust;
uniform float uHot;
uniform float uDamage;
uniform float uFlicker; // damaged lights: 1 stutter, 0 glow dimly without flashing
uniform vec3 uTether; // ship-local direction, zero when free
uniform vec3 uSkin[3];
in vec3 vWorld;
in vec3 vNormal;
in vec3 vObj;
in vec3 vLocal;
in vec3 vPart;
out vec4 outColor;

const float TAU = 6.2831853;
const vec3 SHADE = vec3(0.115, 0.085, 0.29);
const vec3 INK = vec3(0.012, 0.008, 0.05);

float line(float d, float halfWidth) {
  float w = fwidth(d);
  return (1.0 - smoothstep(halfWidth - w, halfWidth + w, abs(d))) * clamp(halfWidth * 3.0 / w, 0.0, 1.0);
}

vec3 toonLight(vec3 n, float bandLow, float bandHigh) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float d = dot(n, uLightDir[i].xyz);
    float lit = 0.62 * smoothstep(bandLow - 0.05, bandLow + 0.05, d)
      + 0.38 * smoothstep(bandHigh - 0.05, bandHigh + 0.05, d);
    sum += uLightColor[i] * uLightDir[i].w * lit;
  }
  return sum;
}

// Painted surroundings for the metal to mirror: indigo below, magenta horizon, teal-white above.
vec3 mirror(vec3 r) {
  float wob = 0.35 * (shipNoise(r * 3.0 + 4.0) - 0.5);
  float h = r.y + wob;
  vec3 c = mix(vec3(0.05, 0.03, 0.2), vec3(0.62, 0.16, 0.6), smoothstep(-0.65, 0.02, h));
  c = mix(c, vec3(0.16, 0.5, 0.8), smoothstep(0.05, 0.4, h));
  return mix(c, vec3(0.85, 0.95, 1.1), smoothstep(0.55, 0.95, h));
}

// Three comets of light chase each other around the rim.
float chaseLevel(float turn) {
  return pow(fract(turn * 3.0 - uChase), 2.4);
}

vec3 hull(vec3 n, vec3 v, float ndv) {
  vec3 o = vObj;
  float r = length(o.xz);
  float ang = atan(o.x, -o.z);
  float top = smoothstep(-0.01, 0.01, o.y);
  vec3 base = mix(vec3(0.15, 0.1, 0.36), vec3(0.36, 0.38, 0.6), top);

  // Copper band, collar and rim lip keep a warm note on the cool metal.
  float aw = fwidth(r);
  float copper = top * smoothstep(0.6 - aw, 0.6 + aw, r) * (1.0 - smoothstep(0.71 - aw, 0.71 + aw, r));
  copper = max(copper, top * (1.0 - smoothstep(0.535 - aw, 0.535 + aw, r)));
  base = mix(base, vec3(0.82, 0.27, 0.07), copper);

  // Brush marks run around the lathe axis, so they vary with radius and only slowly with angle.
  float brush = shipNoise(vec3(r * 70.0, ang * 2.5, 1.0)) * 0.6 + shipNoise(vec3(r * 26.0, ang * 5.0, 8.0)) * 0.4;
  float detail = clamp(1.0 - aw * 45.0, 0.0, 1.0);
  base *= 1.0 + (brush - 0.5) * 0.34 * detail;

  float seg = abs(fract(ang / TAU * 12.0) - 0.5) * TAU / 12.0 * r;
  float seams = line(seg, 0.006) * step(0.73, r) * step(r, 0.84) * top;
  seams = max(seams, line(r - 0.725, 0.007) * top);
  seams = max(seams, line(r - 0.845, 0.006) * top);
  seams = max(seams, line(r - 0.68, 0.007) * (1.0 - top));
  base *= 1.0 - 0.62 * seams;

  float soot = uDamage * smoothstep(0.42, 0.66, shipFbm(o * 2.6 + 11.0));
  base = mix(base, vec3(0.09, 0.06, 0.1), soot * 0.8);

  vec3 light = toonLight(n, 0.18, 0.72);
  vec3 c = base * (SHADE * 1.3 + light * 1.15);

  // Lathe-brushed metal highlights fan out from the axis.
  vec3 tangent = normalize(uBody * vec3(o.z, 0.0, -o.x) + 1e-5);
  float spec = 0.0;
  for (int i = 0; i < 4; i++) {
    vec3 h = normalize(uLightDir[i].xyz + v);
    float th = dot(tangent, h);
    float fan = pow(max(1.0 - th * th, 0.0), 42.0) * smoothstep(0.0, 0.5, dot(n, uLightDir[i].xyz));
    spec += uLightDir[i].w * smoothstep(0.3, 0.55, fan * (0.75 + 0.5 * brush * detail));
  }
  c += vec3(0.62, 0.66, 0.8) * mix(vec3(1.0), base * 1.3, 0.5) * spec * (1.0 - soot);

  float fres = pow(1.0 - ndv, 3.0);
  c += mirror(reflect(-v, n)) * base * (0.5 + 1.3 * fres) * (1.0 - soot);
  float rimBand = smoothstep(0.5, 0.78, 1.0 - ndv);
  c += vec3(0.22, 0.46, 1.15) * rimBand * (0.32 + 0.68 * top) * 0.85;

  // Contact shade under the collar and warm spill from the cabin.
  c *= mix(0.6, 1.0, max(smoothstep(0.545, 0.62, r), step(0.262, o.y)));

  // Each rim light throws a warm pool on the deck around it.
  float slot = ang / TAU * 12.0;
  float turn = (floor(slot) + 0.5) / 12.0;
  float away = length(vec2((fract(slot) - 0.5) * TAU / 12.0 * r, (r - 0.905) * 1.1));
  float pool = exp(-away * away * 130.0) + 0.35 * exp(-away * away * 26.0);
  c += vec3(1.5, 0.5, 0.16) * pool * chaseLevel(turn) * top * (1.0 - uDamage * 0.6);

  float back = clamp(o.z * 0.5 + 0.5, 0.0, 1.0);
  float under = (1.0 - top) * (1.0 - smoothstep(0.3, 0.85, r));
  c += vec3(0.05, 0.42, 1.0) * under * under * (0.15 + uThrust * 0.8) * (0.3 + back);

  vec3 toTether = vec3(uTether.x, 0.0, uTether.z);
  float catchLight = smoothstep(0.72, 1.0, dot(normalize(o.xz + 1e-5), normalize(toTether.xz + 1e-5)))
    * smoothstep(0.55, 1.0, r) * min(1.0, dot(uTether, uTether));
  c += vec3(0.12, 0.85, 1.0) * catchLight * 1.5;

  // Heat soaks in from the leading edge and climbs the hull.
  float lead = smoothstep(0.1, 1.0, r) * (0.62 - 0.5 * o.z / max(r, 0.2));
  float glow = uHot * smoothstep(0.85 - uHot * 0.45, 1.5 - uHot * 0.4, lead + 0.45 * shipFbm(o * 5.0 + vec3(0.0, uTime * 0.7, 0.0)));
  c = mix(c, c * vec3(1.0, 0.35, 0.22), min(1.0, glow * 1.5));
  c += mix(vec3(1.3, 0.07, 0.01), vec3(3.8, 1.3, 0.2), glow * glow) * glow;
  return c;
}

vec3 alien(vec3 n, vec3 v, float ndv, int id) {
  vec3 skin = uSkin[id];
  vec3 d = normalize(vLocal);
  float front = step(d.z, -0.05);
  vec2 q = d.xy / max(-d.z, 0.05);
  vec3 c = skin * (0.6 + 0.4 * smoothstep(-0.7, 0.3, d.y));
  // Paler tummy and a few freckles.
  c = mix(c, skin * 0.6 + 0.42, front * (1.0 - smoothstep(0.5, 0.56, length((q - vec2(0.0, -0.95)) * vec2(1.0, 0.85)))) * 0.75);
  float e = max(fwidth(q.x), fwidth(q.y));
  if (id == 0) {
    float arc = abs(length(q - vec2(0.0, 0.1)) - 0.26);
    float smile = (1.0 - smoothstep(0.03 - e, 0.03 + e, arc)) * step(q.y, -0.04) * front;
    c = mix(c, INK * 4.0, smile);
  } else if (id == 1) {
    // The hungry one: a wide open mouth, a tongue, a tooth and a drip.
    vec2 m = (q - vec2(0.0, -0.12)) / vec2(0.5, 0.42);
    float mouth = max(length(m) - 1.0, (q.y + 0.06) / 0.42);
    float aa = e * 2.5;
    float open = (1.0 - smoothstep(-aa, aa, mouth)) * front;
    vec3 inside = mix(vec3(0.16, 0.01, 0.05), vec3(0.95, 0.2, 0.28), 1.0 - smoothstep(0.55 - aa, 0.55 + aa, length((q - vec2(0.05, -0.5)) / vec2(0.36, 0.3))));
    float tooth = step(abs(q.x + 0.18), 0.075) * step(-0.17, q.y);
    c = mix(c, mix(inside, vec3(1.0, 0.97, 0.9), tooth), open);
    float drip = length((q - vec2(0.36, -0.42 - 0.12 * fract(uTime * 0.6))) / vec2(0.07, 0.17));
    c = mix(c, vec3(0.65, 0.9, 1.0), (1.0 - smoothstep(0.85, 1.05, drip)) * front);
  } else {
    float o = length((q - vec2(0.0, -0.34)) / vec2(0.12, 0.08));
    c = mix(c, INK * 4.0, (1.0 - smoothstep(0.85, 1.15, o)) * front);
  }
  vec3 light = toonLight(n, -0.12, 0.5);
  c *= vec3(0.36, 0.28, 0.5) + light * 1.1 + vec3(0.3, 0.2, 0.12) * smoothstep(0.3, -0.6, n.y);
  return c + skin * smoothstep(0.5, 0.75, 1.0 - ndv) * 0.4;
}

vec3 eye(vec3 v, float ndv, int id) {
  vec3 d = normalize(vLocal);
  vec3 gaze = id == 1 ? normalize(vec3(0.0, 0.14, -1.0)) : vec3(0.0, 0.0, -1.0);
  float a = acos(clamp(dot(d, gaze), -1.0, 1.0));
  float aa = fwidth(a) + 0.01;
  float size = id == 2 ? 0.62 : 0.72;
  vec3 c = vec3(1.7, 1.65, 1.8) * (0.72 + 0.4 * smoothstep(-0.5, 0.6, d.y));
  vec3 iris = id == 2 ? vec3(0.95, 0.5, 0.12) : vec3(0.1, 0.07, 0.3);
  c = mix(c, iris, 1.0 - smoothstep(size - aa, size + aa, a));
  c = mix(c, INK, 1.0 - smoothstep(size * 0.7 - aa, size * 0.7 + aa, a));
  float glint = length(d - normalize(vec3(-0.34, 0.42, -0.85)));
  c = mix(c, vec3(2.0), 1.0 - smoothstep(0.2 - aa, 0.2 + aa, glint));
  float lid = 1.0 - smoothstep(1.02 - vPart.z * 2.1, 1.08 - vPart.z * 2.1, d.y);
  return mix(uSkin[id] * 0.75, c, lid) * (0.75 + 0.25 * ndv);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = shipViewDir(vWorld);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  int mat = int(vPart.x + 0.5);
  int id = int(max(vPart.y, 0.0) + 0.5);
  vec3 c;
  if (mat == 0) {
    c = hull(n, v, ndv);
  } else if (mat == 1) {
    // Rim lights. aLocal.x is the turn fraction.
    float on = chaseLevel(vLocal.x);
    float flicker = mix(1.0, mix(0.5, step(0.45, shipHash(vec3(floor(uTime * 14.0), vLocal.x * 40.0, 2.0))), uFlicker), uDamage);
    vec3 warm = mix(vec3(0.5, 0.1, 0.05), vec3(4.4, 1.7, 0.45), on);
    c = (warm + vec3(3.0, 2.6, 2.0) * on * pow(ndv, 3.0)) * (0.5 + 0.5 * ndv) * mix(0.25, 1.0, flicker);
    float near = smoothstep(0.6, 1.0, dot(normalize(vObj.xz), normalize(uTether.xz + 1e-5))) * min(1.0, dot(uTether, uTether));
    c = mix(c, vec3(0.7, 3.4, 4.0), near);
  } else if (mat == 2) {
    // Engine plates. aLocal.x runs 0 at the centre to 1 at the edge.
    float core = 1.0 - smoothstep(0.1, 0.95, vLocal.x);
    float pulse = 0.93 + 0.07 * sin(uTime * 31.0);
    c = mix(vec3(0.06, 0.5, 1.5), vec3(2.6, 4.2, 5.2), core) * (0.55 + 1.1 * uThrust) * pulse;
  } else if (mat == 3) {
    c = alien(n, v, ndv, id);
  } else if (mat == 4) {
    c = eye(v, ndv, id);
  } else if (mat == 5) {
    // Cabin floor, lit warm from the console.
    c = mix(vec3(0.55, 0.26, 0.3), vec3(0.1, 0.07, 0.24), smoothstep(0.0, 0.46, length(vObj.xz)));
  } else if (mat == 6) {
    c = vec3(0.75, 0.78, 0.95) * (0.45 + toonLight(n, 0.0, 0.5)) + pow(1.0 - ndv, 2.0) * 0.5;
  } else {
    c = uSkin[id] * (1.5 + 0.6 * sin(uTime * 4.0 + float(id) * 2.0));
  }
  outColor = vec4(c, 1.0);
}
