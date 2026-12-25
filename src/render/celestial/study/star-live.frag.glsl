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
// The magnetic field over the surface: x-z the slope, w the strength. Its broad shape is the same for all of a thread.
vec4 broad(vec3 p) {
  vec4 a = grad(p * 4.3 + 3.0 + uClock * 0.012), b = gradT(p * 13.0 + 9.0 + uClock * 0.03, 0.0);
  return vec4(a.xyz + 0.8 * b.xyz, a.w + 0.35 * b.w);
}
// Threads: fine grain smeared along the field. The window of the smear runs along it, and so the gas seems to flow.
vec2 silk(vec3 p, vec3 slope, float foot) {
  vec2 sum = vec2(0.0);
  float all = 0.0;
  float half1 = float(REACH);
  // From afar the fine grain is gone, and grain twice as coarse, and twice again, takes its place.
  float level = clamp(log2(max(foot * 260.0 / 0.22, 1.0)), 0.0, 3.0);
  float coarse = floor(level), into = level - coarse;
  float K = 260.0 * exp2(-coarse), stride = 0.0017 * exp2(level);
  vec3 boil = vec3(0.0, uClock * 0.35, 0.0);
  float phase = uClock * 2.6 + 6.0 * n1T(p * 9.0, 0.0);
  for (int side = -1; side <= 1; side += 2) {
    vec3 q = p, t = vec3(0.0);
    for (int i = 0; i < REACH; i++) {
      // A thread bends slowly: its way is looked up at every other step.
      if (i % 2 == 0) {
        vec3 g = slope + 0.4 * gradT(q * 37.0 + 1.0, 37.0 * foot).xyz;
        t = normalize(cross(q, g) + 0.16 * (g - q * dot(g, q)));
      }
      q = normalize(q + float(side) * t * stride);
      float along = float(side) * (float(i) + 1.0) / half1;
      float w = (1.0 - abs(along) * 0.92) * (1.0 + 0.75 * cos(along * 5.0 - phase));
      float grain = n1T(q * K + boil, K * foot);
      if (into > 0.0) grain = mix(grain, n1T(q * K * 0.5 + boil, 0.5 * K * foot), into);
      sum.x += w * 1.15 * grain;
      sum.y += w * n1T(q * 2.15 * K + 5.0 + boil, 2.15 * K * foot);
      all += w;
    }
  }
  return sum / all;
}
vec3 spectrum(float t) { return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67))); }

vec3 surface(vec3 p, float mu, float foot) {
  vec4 f = broad(p);
  vec2 s = silk(p, f.xyz, foot);
  f.w += 0.1 * n1T(p * 37.0 + 1.0, 37.0 * foot);
  float big = 0.5 * n1(p * 3.1 + 20.0 + uClock * 0.02) + 0.52 * fbmT(p * 6.3 + 52.3 + uClock * 0.05, 6.3 * foot, 4);
  float spot = smoothstep(0.28, 0.5, abs(f.w) + 0.25 * big + 0.5 * s.x) * uSpots;
  float plage = smoothstep(0.16, 0.4, abs(f.w) + 0.35 * big + 0.12 * n1T(p * 24.0, 24.0 * foot)) * (1.0 - spot);
  float far = smoothstep(0.0015, 0.006, foot);
  // Cells of boiling gas, small enough to say how large it all is.
  float grains = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = i == 0 ? 170.0 : 420.0;
    grains += (0.5 - abs(n1T(p * k + uClock * 0.5, k * foot) + 0.5 * n1T(p * k * 2.0 - uClock * 0.4, k * 2.0 * foot))) * (1.0 - smoothstep(0.16, 0.5, k * 2.0 * foot)) * (i == 0 ? 0.5 : 0.4);
  }
  float net = 1.0 - smoothstep(0.0, 0.16, abs(fbmT(p * 9.0 + 4.0 + uClock * 0.04, 9.0 * foot, 3)));
  float heat = 0.42 + 0.75 * big + 0.95 * s.x + 1.7 * s.y + 1.0 * (grains - 0.3) + mix(0.8, 0.42, far) * plage + 0.13 * net;
  // From afar it is one glowing ball: its dark parts are lit up by what is too fine to see.
  heat += 0.26 * far * (1.0 - plage);
  heat = mix(heat, 0.10 + 0.9 * max(s.x + s.y, 0.0), 0.85 * spot);
  // Dark ribbons of cooler gas that hang over it.
  float ribbon = 1.0 - smoothstep(0.0, 0.07, abs(0.5 * n1(p * 2.9 + 40.0) + 0.52 * fbmT(p * 5.9 + 92.9 + uClock * 0.02, 5.9 * foot, 4) + 0.22 * s.x + 0.1 * s.y));
  heat -= 0.3 * ribbon * smoothstep(-0.1, 0.2, n1(p * 1.7 + 8.0));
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
    c = surface(p, mu, way * uPixel / pow(max(mu, 0.06), 0.3)) * solid;
  }
  // The gas over the edge, through a thin shell in steps: hairs of fire, sheets that tear off, and a wide thin glow.
  if (middle > 0.0 && b < 1.6) {
    float out1 = sqrt(max(1.32 * 1.32 - b * b, 0.0));
    float stop = b < 1.0 ? middle - sqrt(1.0 - b * b) : middle + out1;
    float from = max(middle - out1, 0.0);
    float step1 = (stop - from) / float(SHELL);
    vec3 sum = vec3(0.0);
    float shake = 0.5 + 0.5 * hash3(vec3(gl_FragCoord.xy, 3.0 + floor(uClock * 60.0))).x;
    if (b > 0.93 && out1 > 0.0)
      for (int i = 0; i < SHELL; i++) {
        vec3 q = uEye + ray * (from + (float(i) + shake) * step1);
        float r = length(q), high = r - 1.0;
        if (high < 0.0) continue;
        vec3 u = q / r;
        vec3 lean = gradT(u * 5.0, 0.0).xyz * high * 0.9;
        float place = smoothstep(-0.05, 0.42, n1T(u * 4.2 + 7.0 + uClock * 0.03, 0.0) + 0.4 * n1T(u * 11.0, 0.0));
        float hair = pow(max(1.0 - 2.4 * abs(n1T((u + lean) * 95.0 + uClock * 0.4, 95.0 * foot)), 0.0), 3.0) + 0.7 * pow(max(1.0 - 2.4 * abs(n1T((u + lean * 1.4) * 230.0 - uClock * 0.7, 230.0 * foot)), 0.0), 3.0);
        float low = exp(-high * mix(75.0, 26.0, place));
        sum += smoothstep(0.93, 1.0, b) * (hair * low * 3.2) * step1 * mix(uHot, uRim, clamp(high * 14.0, 0.0, 1.0));
      }
    float high = max(b - 1.0, 0.0);
    // Tongues of fire that stand on the edge, in groups, each torn into threads.
    if (b >= 1.0 && uFlames > 0.0) {
      vec3 u = near / b;
      for (int i = 0; i < 3; i++) {
        float k = float(i);
        float group = smoothstep(0.02, 0.4, n1(u * (5.0 + 3.0 * k) + 7.0 + 9.0 * k + uClock * 0.05) + 0.3 * n1T(u * 23.0 + uClock * 0.2, 23.0 * foot));
        float tall = (0.012 + 0.16 * group * group) * uFlames * (1.0 - 0.25 * k);
        float up = high / tall;
        if (up > 1.6) continue;
        vec3 q = u * (26.0 + 21.0 * k) + 3.7 * k;
        q += 1.3 * gradT(vec3(u * 15.0) + up * 0.7 + k + uClock * 0.1, 0.0).xyz * up;
        q += u.zxy * (up * 1.5 - uClock * 0.6);
        float body = fbmT(q, 30.0 * foot, 5) + 0.42 - 0.62 * up;
        float line = pow(max(1.0 - 3.4 * abs(fbmT(q * 1.7 + 5.0, 50.0 * foot, 4)), 0.0), 3.0);
        float fire = smoothstep(0.0, 0.5, body) * (0.25 + 1.5 * line);
        vec3 tint = mix(uHot * 1.3, uRim, smoothstep(0.0, 0.55, up + 0.4 * (0.5 - body)));
        if (uHolo > 0.0) tint = mix(tint, spectrum(0.5 * up + 0.3 * k + 0.1) * 1.5, 0.8 * uHolo);
        c += fire * tint * (1.1 - 0.2 * k) * uLight * (1.0 - smoothstep(1.0, 1.6, up));
      }
    }
    vec3 halo = uRim * (0.3 * exp(-high * 45.0) + 0.05 * exp(-high * 8.0) + 0.012 / (1.0 + 9.0 * high)) * step(1.0, b);
    if (uHolo > 0.0) {
      vec3 bow = spectrum(high * 7.0 + 0.15 + 0.2 * n1T(near * 3.0, 0.0));
      sum = mix(sum, sum.g * 1.6 * bow + sum * 0.3, 0.75 * uHolo);
      halo += uHolo * 0.14 * bow * exp(-high * 9.0) * step(1.0, b);
    }
    c += (sum + halo) * uLight * 0.8;
  }
  outColor = vec4(c, solid);
}
