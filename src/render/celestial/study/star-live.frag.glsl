precision highp float;
precision highp int;
// The star of star.frag.glsl in motion, with its noise read from a block made beforehand. Its gas runs along the threads.
uniform vec3 uEye;        // from the star's middle, radii
uniform mat4 uUnproject;
uniform float uPixel;
uniform float uClock;
uniform vec3 uDeep;
uniform vec3 uBase;
uniform vec3 uHot;
uniform vec3 uRim;
uniform float uHolo;      // how far its colour turns with the angle
uniform float uSpots;
uniform float uFlames;
uniform float uLight;
in vec2 vAt;
out vec4 outColor;

#include <study_noise>
#include <study_volume>
uniform samplerCube uWays0, uWays1, uMasks0, uMasks1;
uniform float uShare;     // from the first set to the second
uniform highp sampler3D uGrain;
vec4 cubes(samplerCube a, samplerCube b, vec3 p) {
  if (uShare <= 0.0) return texture(a, p);
  if (uShare >= 1.0) return texture(b, p);
  return mix(texture(a, p), texture(b, p), uShare);
}
uniform samplerCube uThreads;
uniform float uFinest;    // the finest level of them that is painted
uniform float uSides;     // pixels along a side of them
#include <star_shared>
// Broad noise from the grain: four octaves in two reads.
float gas(vec3 p, float wide) {
  vec2 a = grainT(p, wide), b = grainT(p * 4.1 + 11.7, wide * 4.1);
  return 0.75 * (0.5 * a.x + 0.26 * a.y + 0.135 * b.x + 0.07 * b.y);
}
// The threads (star-silk.frag.glsl) at this moment: broad ones that flow, and fine ones.
vec2 silk(vec3 p, vec3 way, float phase, float foot) {
#ifdef NO_THREADS
  return vec2(0.0);
#else
  // The middle of a side has the largest pixels. A little softer than one for one, or it glitters where streams part.
  float level = max(log2(max(foot * uSides * 0.5, 1e-3)) + 0.15, uFinest);
  vec4 sum = textureLod(uThreads, p, level);
  sum -= 0.5;
  float broad = sum.x + 0.75 * (cos(phase) * sum.y + sin(phase) * sum.z);
  // Lines of equal height of what is smeared run along the threads as well, and are as sharp as the screen.
  vec2 at = vec2(sum.w + 0.35 * broad, sum.w - 0.5 * broad) * 5.5;
  vec2 line = (1.0 - 4.0 * abs(fract(at) - 0.5)) * (1.0 - smoothstep(0.15, 0.9, fwidth(at)));
  float fine = 0.15 * (line.x + line.y);
  return 0.75 * vec2(1.15 * broad, fine);
#endif
}
vec3 spectrum(float t) { return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67))); }

vec3 surface(vec3 p, float mu, float foot) {
  vec4 f = cubes(uWays0, uWays1, p), m = cubes(uMasks0, uMasks1, p);
  f.w = (f.w - 0.5) * 2.5;
  float big = (m.r - 0.5) / 0.7;
  // Neighbours do not pulse together.
  vec2 s = silk(p, normalize(f.xyz * 2.0 - 1.0), uClock * 2.6 + 5.0 * f.w + 7.0 * big, foot);
  float spot = smoothstep(0.28, 0.5, abs(f.w) + 0.25 * big + 0.5 * s.x) * uSpots;
  float plage = smoothstep(0.16, 0.4, abs(f.w) + 0.35 * big) * (1.0 - spot);
  float far = smoothstep(0.0015, 0.006, foot);
  // Cells of boiling gas, small enough to say how large it all is.
  float grains = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = i == 0 ? 170.0 : 420.0;
    vec2 cell = 0.75 * grainT(p * k + vec3(uClock * 0.5), k * foot);
    grains += (0.5 - abs(cell.x + 0.5 * cell.y)) * (1.0 - smoothstep(0.16, 0.5, k * 2.0 * foot)) * (i == 0 ? 0.5 : 0.4);
  }
  float heat = 0.47 + 0.75 * big + 0.95 * s.x + 1.7 * s.y + 1.0 * (grains - 0.3) + mix(0.8, 0.42, far) * plage + 0.13 * m.a;
  // From afar it is one glowing ball: its dark parts are lit up by what is too fine to see.
  heat += 0.26 * far * (1.0 - plage);
  heat = mix(heat, 0.10 + 0.9 * max(s.x + s.y, 0.0), 0.85 * spot);
  // Dark ribbons of cooler gas that hang over it.
  float ribbon = 1.0 - smoothstep(0.0, 0.07, abs((m.g - 0.5) * 0.8 + 0.22 * s.x + 0.1 * s.y));
  heat -= 0.3 * ribbon * m.b;
  heat = clamp(heat, 0.02, 1.35);
  vec3 c = heat < 0.5 ? mix(uDeep, uBase, smoothstep(0.0, 0.5, heat)) : mix(uBase, uHot, smoothstep(0.5, 1.15, heat));
  c *= 0.06 + 1.6 * heat * heat * heat + 0.35 * heat;
  float edge = pow(1.0 - mu, 2.4);
  c = c * (0.45 + 0.75 * pow(mu, 0.55)) + uRim * edge * (0.7 + 1.4 * max(s.x + s.y, 0.0));
  if (uHolo > 0.0) {
    // A sheen like that of a film of oil: it turns with the angle and with the threads.
    vec3 film = spectrum(1.35 * mu + 0.55 * f.w + 1.2 * s.x + 0.08 * big);
    vec3 cool = mix(vec3(dot(film, vec3(0.33))), film, 1.25) * mix(vec3(1.0), 0.4 + 1.1 * uBase, 0.35);
    c = mix(c, cool * (0.12 + 1.5 * heat * heat), uHolo * (0.45 + 0.55 * edge));
  }
  return c * uLight;
}

void main() {
  vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
  vec3 ray = normalize(far.xyz / far.w);
  float middle = -dot(uEye, ray);
  vec3 near = uEye + ray * middle;
  float b = length(near);
  float foot = max(middle, 0.0) * uPixel;
  vec3 c = vec3(0.0);
  float solid = 0.0;
  if (b < 1.0 && middle > 0.0) {
    float way = middle - sqrt(1.0 - b * b);
    vec3 p = normalize(uEye + ray * way);
    float mu = max(-dot(p, ray), 0.0);
    solid = smoothstep(1.0, 1.0 - 1.5 * foot, b);
#ifdef NO_SURFACE
    c = uBase * solid;
#else
    c = surface(p, mu, way * uPixel / pow(max(mu, 0.06), 0.3)) * solid;
#endif
  }
#ifndef NO_EDGE
  // The gas over the edge, through a thin shell in steps: hairs of fire, sheets that tear off, and a wide thin glow.
  if (middle > 0.0 && b < 1.6) {
    // It ends where the eye looks level. For a ship low in this gas that would be a line across the sky.
    float level = smoothstep(0.0, 0.33, middle / length(uEye));
    float out1 = sqrt(max(1.32 * 1.32 - b * b, 0.0));
    float stop = b < 1.0 ? middle - sqrt(1.0 - b * b) : middle + out1;
    float from = max(middle - out1, 0.0);
    float step1 = (stop - from) / float(SHELL);
    vec3 sum = vec3(0.0);
    float shake = 0.5 + 0.5 * hash3(vec3(gl_FragCoord.xy, 3.0 + floor(uClock * 60.0))).x;
    vec3 edge = near / b;
    vec3 lean1 = b > 0.93 ? gradT(edge * 5.0, 0.0).xyz * 0.9 : vec3(0.0);
    float place = smoothstep(-0.05, 0.42, n1T(edge * 4.2 + 7.0 + uClock * 0.03, 0.0) + 0.4 * n1T(edge * 11.0, 0.0));
    if (b > 0.93 && out1 > 0.0)
      for (int i = 0; i < SHELL; i++) {
        vec3 q = uEye + ray * (from + (float(i) + shake) * step1);
        float r = length(q), high = r - 1.0;
        if (high < 0.0) continue;
        vec3 u = q / r;
        vec3 lean = lean1 * high;
        vec2 strand = max(1.0 - 1.8 * abs(grainT((u + lean) * 105.0 + uClock * 0.4, 105.0 * foot)), 0.0);
        float hair = strand.x * strand.x * strand.x + 0.7 * strand.y * strand.y * strand.y;
        float low = exp(-high * mix(75.0, 26.0, place));
        sum += smoothstep(0.93, 1.0, b) * (hair * low * 3.2) * step1 * mix(uHot, uRim, clamp(high * 14.0, 0.0, 1.0));
      }
    float high = max(b - 1.0, 0.0);
    // Tongues of fire that stand on the edge, in groups, each torn into threads.
    if (b >= 1.0 && uFlames > 0.0) {
      vec3 u = near / b;
      for (int i = 0; i < 3; i++) {
        float k = float(i);
        float group = smoothstep(-0.08, 0.36, n1T(u * (5.0 + 3.0 * k) + 7.0 + 9.0 * k + uClock * 0.07, 0.0) + 0.3 * n1T(u * 23.0 + uClock * 0.2, 23.0 * foot));
        float tall = (0.012 + 0.21 * group * group) * uFlames * (1.0 - 0.25 * k);
        float up = high / tall;
        if (up > 1.6) continue;
        vec3 q = u * (26.0 + 21.0 * k) + 3.7 * k;
        q += 1.9 * gradT(vec3(u * 15.0) + up * 0.7 + k + uClock * 0.1, 0.0).xyz * up;
        q += u.zxy * (up * 1.5 - uClock * 0.6);
        float body = gas(q, 30.0 * foot) + 0.42 - 0.62 * up;
        float line = pow(max(1.0 - 3.4 * abs(gas(q * 1.7 + 5.0, 50.0 * foot)), 0.0), 3.0);
        float fire = smoothstep(0.0, 0.5, body) * (0.18 + 1.8 * line);
        vec3 tint = mix(uHot * 1.3, uRim, smoothstep(0.0, 0.55, up + 0.4 * (0.5 - body)));
        if (uHolo > 0.0) tint = mix(tint, spectrum(0.5 * up + 0.3 * k + 0.1) * 1.5, 0.8 * uHolo);
        c += fire * tint * (1.1 - 0.2 * k) * uLight * (1.0 - smoothstep(1.0, 1.6, up)) * level;
      }
    }
    vec3 halo = uRim * (0.3 * exp(-high * 45.0) + 0.05 * exp(-high * 8.0) + 0.012 / (1.0 + 9.0 * high)) * step(1.0, b);
    if (uHolo > 0.0) {
      vec3 bow = spectrum(high * 7.0 + 0.15 + 0.2 * n1T(near * 3.0, 0.0));
      sum = mix(sum, sum.g * 1.6 * bow + sum * 0.3, 0.75 * uHolo);
      halo += uHolo * 0.14 * bow * exp(-high * 9.0) * step(1.0, b);
    }
    c += (sum + halo) * uLight * 0.8 * level;
  }
#endif
  outColor = vec4(c, solid);
}
