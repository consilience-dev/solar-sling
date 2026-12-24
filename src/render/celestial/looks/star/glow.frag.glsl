precision highp float;
precision highp int;
#include <relativity>
#include <world_noise>
#include <celestial_star_body>

uniform vec3 uToMiddle;
uniform mat3 uToGround;
uniform mat3 uFrame;
uniform float uPixel;
uniform vec3 uSeed;
uniform float uClock;
uniform float uReach;     // the light ends here, radii
uniform vec3 uHalo;
uniform vec3 uFlame;
uniform float uCorona;
uniform float uFlames;    // arches of fire at the edge
uniform float uWind;      // gas that streams off
uniform float uGlare;     // rays and a cross, for a star too bright to look at
uniform float uNear;      // 0 right over the star, 1 far from it

in vec3 vRay;
out vec4 outColor;

float fan(float turn, float count, float drift) {
  float at = turn / 6.2831853 * count + drift;
  float i = floor(at), f = fract(at);
  float a = wnHash(vec3(mod(i, count), count, 1.0)).x, b = wnHash(vec3(mod(i + 1.0, count), count, 1.0)).x;
  return pow(mix(a, b, f * f * (3.0 - 2.0 * f)), 4.0);
}

void main() {
  vec3 ray = normalize(vRay);
  vec3 eye = -uToMiddle;
  Meet m = meetStar(eye, ray);
  float middle = dot(uToMiddle, ray);
  float pixel = max(m.way, 0.0) * uPixel;
  float outside = m.isHit ? 0.0 : clamp(m.gap / max(pixel, 1e-6), 0.0, 1.0);
  float high = m.gap;
  // Seen from right over the star the thin light would fog everything.
  float haze = mix(0.12, 1.0, uNear);
  // Only what lies ahead of the eye: the gas over a low ship would else cover the whole sky.
  float ahead = smoothstep(0.05, 0.7, middle / length(uToMiddle));
  float far = length(m.at);
  float window = 1.0 - smoothstep(0.35, 1.0, (far - 1.0) / (uReach - 1.0));
  vec3 p = uToGround * (m.at / far);
  vec3 color = vec3(0.0);

  // Rays of the thin outer gas, fixed to the star, so that they turn with it and stay when the eye moves.
  vec4 broad = wnLayers(p + uSeed, 1.9, 3, 0.6, 0.0);
  float rays = clamp(0.6 + 0.75 * broad.x + 0.45 * wnNoise(p * 8.5 + uSeed.zxy).x, 0.06, 2.0);
  float skin = exp(-high * 26.0);
  float body = exp(-high * 3.4 / (0.35 + 0.75 * rays)) * rays;
  float wide = 1.0 / (1.0 + 3.0 * high + 3.5 * high * high);
  color += uHalo * uCorona * ahead * (1.1 * skin + haze * (0.55 * body + 0.16 * wide));

  if (uFlames > 0.0 && high < 0.6 && outside > 0.0) {
    // Fire that hangs over the edge in arches and torn sheets.
    vec3 q = wnDrift(p, 5.0, 0.07) ;
    float place = smoothstep(0.1, 0.75, wnNoise(p * 2.3 + uSeed.yzx + 0.01 * uClock).x + 0.32 * uFlames);
    float tall = (0.03 + 0.24 * place * place) * uFlames;
    float up = high / max(tall, 1e-3);
    vec3 s = vec3(q * 13.0) + (m.at / far) * high * 9.0 - vec3(0.0, 0.0, 0.05 * uClock);
    float thread = abs(wnNoise(s).x);
    float threads = exp(-thread * thread * 60.0) + 0.6 * exp(-pow(abs(wnNoise(s * 2.3 + 3.1).x), 2.0) * 45.0);
    float sheet = 0.28 + 0.4 * wnNoise(s * 0.6).x;
    float fire = place * (threads + max(sheet, 0.0)) * exp(-up * up * 1.6);
    color += ahead * ahead * uFlame * (fire * mix(0.9, 2.6, uNear) + 1.3 * exp(-high * 75.0));
  }
  if (uWind > 0.0) {
    // Clumps that race outward.
    float out1 = log(max(far, 1.0));
    vec3 s = p * 3.4 + uSeed - p * (out1 * 1.5) ;
    vec4 clump = wnLayers(s + p * uClock * 0.22, 1.6, 4, 0.62, 0.0);
    float strand = 1.0 - smoothstep(0.0, 0.34, abs(wnNoise(p * 7.0 + clump.yzw * 0.05 + uClock * 0.05).x));
    float gas = clamp(0.12 + 0.8 * clump.x + 0.45 * strand * strand, 0.0, 1.6) * exp(-high * 1.1);
    color += uWind * gas * mix(uHalo, uFlame, clamp(0.4 + 0.9 * clump.x, 0.0, 1.0)) * mix(0.25, 1.0, uNear);
  }
  color *= outside * window;

  if (uGlare > 0.0 && middle > 0.0) {
    vec3 off = (ray * middle - uToMiddle) * uFrame;
    // How far it passes, not that as seen along the way to the middle, which is less far from it.
    float r = max(length(off), 1e-4);
    off.xy *= r / max(length(off.xy), 1e-5);
    float turn = atan(off.y, off.x) + 3.14159265;
    float past = max(r - 0.97, 0.0);
    // A star that is hardly a pixel across keeps its rays.
    float unit1 = max(1.0, 7.0 * pixel);
    float light = 0.34 / (1.0 + 1.8 * past + 1.5 * past * past) * (0.35 + 1.3 * fan(turn, 46.0, uClock * 0.1) + 0.8 * fan(turn, 29.0, -uClock * 0.06));
    vec2 g = abs(off.xy) / unit1;
    float thin = 0.045;
    float arms = exp(-g.y * g.y / (thin * thin)) * pow(max(1.0 - g.x / 9.0, 0.0), 3.0) + exp(-g.x * g.x / (thin * thin)) * pow(max(1.0 - g.y / 9.0, 0.0), 3.0);
    float rim = 1.0 - smoothstep(0.55, 1.0, r / uReach);
    color += uGlare * mix(uHalo, vec3(1.0), 0.35) * (light * rim * step(1.0, r) + 0.9 * arms) * haze * haze * ahead;
  }
  outColor = vec4(color, 0.0);
}
