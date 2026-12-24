precision highp float;
precision highp int;
#include <common>
#include <relativity>
float gKelvin = 9000.0;
#define uDiscK gKelvin
#include <celestial_hole_gas>

// Two black holes that bend each other's light, each with its own whirl of gas, inside a wider ring of gas that both
// feed from. Every ray is followed step by step. Lengths are in horizons of the first hole, seen from the middle.
uniform vec3 uToMiddle;      // from the eye
uniform float uRadius;       // cu to a horizon of the first
uniform vec4 uHoles[2];      // where, and radius of the horizon
uniform mat3 uToDisc[2];     // world to the axes of each one's gas
uniform vec3 uSpeed[2];      // in shares of the speed of light
uniform float uHeat[2];      // of the gas at its inner edge, K
uniform mat3 uToOrbit;       // world to the plane they turn in: x from the first to the second, z the axis
uniform float uApart;
uniform float uBalance;      // the first one's way to the middle, as a share of the distance
uniform float uEnd;          // light runs straight outside this
uniform float uPixel;
uniform float uFlowRate;     // rad/s of the pair
uniform float uWideGain;
uniform mat4 uToScreen;
uniform sampler2D uScreen;
uniform samplerCube uCube;

in vec3 vRay;
out vec4 outColor;

const float FRAME_FADE = 0.8;

vec3 bend(vec3 p, vec3 v) {
  vec3 a = vec3(0.0);
  float vv = dot(v, v);
  for (int i = 0; i < 2; i++) {
    vec3 d = p - uHoles[i].xyz;
    float rr = dot(d, d), dv = dot(d, v);
    a -= d * 1.5 * uHoles[i].w * (rr * vv - dv * dv) / (rr * rr * sqrt(rr));
  }
  return a;
}

vec3 skyFrom(vec3 from) {
  vec4 at = uToScreen * vec4(from, 0.0);
  vec2 rim = abs(at.xy) / max(at.w, 1e-4);
  float framed = at.w <= 0.0 ? 0.0 : 1.0 - smoothstep(FRAME_FADE, 1.0, max(rim.x, rim.y));
  vec3 light = framed < 1.0 ? textureLod(uCube, vec3(-from.x, from.yz), 0.0).rgb : vec3(0.0);
  return framed > 0.0 ? mix(light, textureLod(uScreen, 0.5 + 0.5 * at.xy / at.w, 0.0).rgb, framed) : light;
}

// The ring round both, which their turning keeps clear of the middle, and two arms that fall from it to the holes.
vec4 wideGas(vec3 p, vec3 dir, float away) {
  vec3 q = uToOrbit * p;
  float r = length(q.xy) / uApart;
  if (r > 4.6 || r < 0.25) return vec4(0.0);
  float angle = atan(q.y, q.x);
  float slant = 1.0 / max(abs(dot(uToOrbit * dir, vec3(0.0, 0.0, 1.0))), 0.14);
  float blur = away * uPixel * slant / uApart;
  float lod = log2(max(blur * 0.42 * 256.0, 1.0));
  // The arms turn with the holes. The ring turns by itself, slower the farther out.
  float slower = uFlowRate * pow(max(r, 1.0), -1.5);
  vec4 gas = vec4(0.0);
  float wind = 90.0 / max(uFlowRate * 12.0, 1.0);
  for (int i = 0; i < 2; i++) {
    float phase = uClock / wind + 0.5 * float(i);
    float age = fract(phase);
    float turn = angle + (uFlowRate - slower) * (age - 0.5) * wind;
    vec2 uv = vec2(turn / 6.2831853 + 0.37 * floor(phase) + 0.21 * float(i), r * 0.42 + 0.61 * floor(phase)) + uSeedShift;
    vec4 a = textureLod(uGas, uv, lod);
    vec4 b = textureLod(uGas, uv * vec2(3.0, 3.7) + 0.31, lod + 1.9);
    gas += a * (0.55 + 0.9 * b) * (1.0 - abs(2.0 * age - 1.0));
  }
  float wall = 1.72 + 0.16 * cos(angle * 2.0 - 1.1) + 0.3 * (0.5 - gas.g);
  float ring = smoothstep(wall, wall + 0.28, r) * smoothstep(4.5, 2.4, r + 0.9 * (0.5 - gas.g));
  float arms = 0.0;
  for (int i = 0; i < 2; i++) {
    // From the ring to where each hole is, winding ahead of it.
    float start = i == 0 ? 3.14159265 : 0.0;
    float own = i == 0 ? uBalance : 1.0 - uBalance;
    float f = clamp((r - own) / (1.95 - own), 0.0, 1.0);
    float at = start + 0.25 - 1.9 * f;
    float off = abs(mod(angle - at + 3.14159265, 6.2831853) - 3.14159265) * r;
    float width = mix(0.05, 0.22, f);
    arms += exp(-off * off / (width * width)) * smoothstep(own * 0.75, own + 0.08, r) * smoothstep(2.1, 1.6, r);
  }
  float body = clamp(ring + 0.85 * arms, 0.0, 1.0);
  if (body < 0.003) return vec4(0.0);
  float streak = mix(0.1, 1.15, gas.r * gas.r) * mix(0.4, 1.4, gas.g) + 0.9 * gas.b * gas.b;
  float hot = pow(1.7 / max(r, 0.5), 1.6);
  vec3 flow = cross(uToOrbit[0] * 0.0 + vec3(0.0, 0.0, 1.0), vec3(q.xy, 0.0) / max(length(q.xy), 1e-4));
  float beta = sqrt(0.5 * (uHoles[0].w + uHoles[1].w) / (r * uApart));
  float D = sqrt(1.0 - beta * beta) / (1.0 + beta * dot(flow, uToOrbit * dir));
  vec3 color = gasColor(mix(3300.0, 5200.0, clamp(hot * 0.6 + 0.4 * arms, 0.0, 1.0)), D, 0.25);
  float cover = clamp(body * (0.25 + 0.75 * gas.r + 0.35 * gas.b), 0.0, 1.0);
  cover = 1.0 - pow(1.0 - 0.9 * cover, min(slant, 3.0) * 0.6);
  return vec4(color * streak * hot * uWideGain * (1.0 + 1.4 * arms) * cover, cover);
}

vec4 ownGas(int i, vec3 p, vec3 dir, float away) {
  vec3 d = (uToDisc[i] * (p - uHoles[i].xyz)) / uHoles[i].w;
  float r = length(d.xy);
  vec3 local = uToDisc[i] * dir;
  gKelvin = uHeat[i];
  gFootprint = away * uPixel / uHoles[i].w;
  float bulk = sqrt(max(1.0 - dot(uSpeed[i], uSpeed[i]), 0.01)) / (1.0 + dot(uSpeed[i], dir));
  return thinDisc(r, vec3(d.xy / max(r, 1e-4), 0.0), local, bulk, 1.0);
}

void main() {
  vec3 ray = normalize(vRay);
  vec3 p = -uToMiddle, v = ray;
  float middle = dot(uToMiddle, ray);
  float past = length(uToMiddle - ray * middle);
  float away = 0.0;
  bool isInside = dot(p, p) < uEnd * uEnd;
  if (!isInside) {
    if (middle < 0.0 || past > uEnd) discard;
    away = middle - sqrt(uEnd * uEnd - past * past);
    p += ray * away;
  }
  vec4 gas = vec4(0.0);
  vec3 ringLight = vec3(0.0);
  float hidden = 0.0; // how far away something hides what is behind it
  bool isCaught = false;
  float noise = 0.0;
  for (int k = 0; k < STEPS; k++) {
    float step1 = 1e9;
    for (int i = 0; i < 2; i++) {
      float h = uHoles[i].w;
      float r = length(p - uHoles[i].xyz);
      if (r < h) { isCaught = true; break; }
      step1 = min(step1, r > 8.0 * h ? 0.22 * r : 0.13 * max(r - 0.7 * h, 0.0) + 0.015 * h);
    }
    if (isCaught) { if (hidden == 0.0) hidden = away; break; }
    vec3 half1 = v + bend(p, v) * step1 * 0.5;
    vec3 next = p + half1 * step1;
    vec3 speed = v + bend(p + v * step1 * 0.5, half1) * step1;
    float long1 = distance(next, p);

    // The three sheets of gas that this step may cross, nearest first.
    vec3 t = vec3(2.0);
    for (int i = 0; i < 2; i++) {
      vec3 n = vec3(uToDisc[i][0].z, uToDisc[i][1].z, uToDisc[i][2].z);
      float a = dot(p - uHoles[i].xyz, n), b = dot(next - uHoles[i].xyz, n);
      if (a * b < 0.0) t[i] = a / (a - b);
    }
    vec3 n = vec3(uToOrbit[0].z, uToOrbit[1].z, uToOrbit[2].z);
    float a = dot(p, n), b = dot(next, n);
    if (a * b < 0.0) t.z = a / (a - b);
    for (int c = 0; c < 3 && gas.a < 0.995; c++) {
      int which = t.x <= t.y && t.x <= t.z ? 0 : t.y <= t.z ? 1 : 2;
      float f = t[which];
      if (f > 1.0) break;
      t[which] = 2.0;
      vec3 q = mix(p, next, f);
      vec3 dir = normalize(mix(v, speed, f));
      float far = away + f * long1;
      vec4 s = which == 2 ? wideGas(q, dir, far) : ownGas(which, q, dir, far);
      gas += (1.0 - gas.a) * s;
      if (hidden == 0.0 && gas.a > 0.5) hidden = far;
    }
    // Light that lingers beside a hole piles up in a thin bright line.
    for (int i = 0; i < 2; i++) {
      float h = uHoles[i].w;
      float r = (length(mix(p, next, 0.5) - uHoles[i].xyz) / h - 1.5) / 0.09;
      ringLight += (1.0 - 0.9 * gas.a) * exp(-r * r) * long1 / h * vec3(1.0, 0.74, 0.46);
    }
    away += long1;
    p = next;
    v = speed;
    if (gas.a > 0.995 || (dot(p, p) > uEnd * uEnd && dot(p, v) > 0.0)) break;
  }
  // The little that light is bent beyond the edge of the picture fades in, so that the edge does not show.
  float keep = isInside ? 1.0 : 1.0 - smoothstep(0.7, 0.99, past / uEnd);
  vec3 color = gas.rgb;
  if (!isCaught && gas.a < 0.995) color += (1.0 - gas.a) * keep * skyFrom(normalize(mix(ray, normalize(v), keep)));
  color += min(ringLight * ringLight * 0.05, vec3(6.0));
  float cover = isCaught ? 1.0 : max(gas.a, keep);
  outColor = vec4(min(color, 2000.0), cover);
  vec4 hit = uToScreen * vec4(cameraPosition + ray * hidden * uRadius, 1.0);
  gl_FragDepth = hidden > 0.0 && hit.w > 0.0 ? clamp(0.5 + 0.5 * hit.z / hit.w, 0.0, 1.0) : 1.0;
}
