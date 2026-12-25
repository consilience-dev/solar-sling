precision highp float;
precision highp int;
// A study of a star close by: silk threads of gas that follow its magnetic field, seen down to the pixel.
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

vec3 hash3(vec3 p) {
  uvec3 v = uvec3(ivec3(p) + 100000) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v) * (2.0 / 4294967295.0) - 1.0;
}
// Smooth noise and its slope.
vec4 grad(vec3 x) {
  vec3 i = floor(x), w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  vec3 ga = hash3(i), gb = hash3(i + vec3(1, 0, 0)), gc = hash3(i + vec3(0, 1, 0)), gd = hash3(i + vec3(1, 1, 0));
  vec3 ge = hash3(i + vec3(0, 0, 1)), gf = hash3(i + vec3(1, 0, 1)), gg = hash3(i + vec3(0, 1, 1)), gh = hash3(i + 1.0);
  float va = dot(ga, w), vb = dot(gb, w - vec3(1, 0, 0)), vc = dot(gc, w - vec3(0, 1, 0)), vd = dot(gd, w - vec3(1, 1, 0));
  float ve = dot(ge, w - vec3(0, 0, 1)), vf = dot(gf, w - vec3(1, 0, 1)), vg = dot(gg, w - vec3(0, 1, 1)), vh = dot(gh, w - 1.0);
  float k4 = va - vb - vc + vd, k5 = va - vc - ve + vg, k6 = va - vb - ve + vf, k7 = -va + vb + vc - vd + ve - vf - vg + vh;
  float v = va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * k4 + u.y * u.z * k5 + u.z * u.x * k6 + u.x * u.y * u.z * k7;
  vec3 d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) + u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh)
    + du * (vec3(vb, vc, ve) - va + u.yzx * vec3(k4, k5, k6) + u.zxy * vec3(k6, k4, k5) + u.yzx * u.zxy * k7);
  return vec4(d, v);
}
float n1(vec3 p) { return grad(p).w; }
float fbm(vec3 p, int many) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < many; i++) { s += a * n1(p); p = p * 2.03 + 11.7; a *= 0.52; }
  return s;
}
// The magnetic field over the surface: x-z the slope, w the strength.
vec4 field(vec3 p) {
  vec4 a = grad(p * 4.3 + 3.0), b = grad(p * 13.0 + 9.0), c = grad(p * 37.0 + 1.0);
  return vec4(a.xyz + 0.8 * b.xyz + 0.4 * c.xyz, a.w + 0.35 * b.w + 0.1 * c.w);
}
float show(float freq, float foot) { return 1.0 - smoothstep(0.16, 0.5, freq * foot); }

// Threads: fine grain smeared along the field.
vec2 silk(vec3 p, float foot) {
  vec2 sum = vec2(0.0);
  float all = 0.0;
  for (int side = -1; side <= 1; side += 2) {
    vec3 q = p;
    for (int i = 0; i < 12; i++) {
      vec3 g = field(q).xyz;
      vec3 t = normalize(cross(q, g) + 0.16 * (g - q * dot(g, q)));
      q = normalize(q + float(side) * t * 0.0010);
      float w = 1.0 - float(i) / 13.0;
      sum.x += w * (n1(q * 260.0) * show(260.0, foot) + (0.16 + 0.5 * smoothstep(0.35, 0.05, show(260.0, foot))) * n1(q * 110.0));
      sum.y += w * n1(q * 560.0 + 5.0) * show(560.0, foot);
      all += w;
    }
  }
  return sum / all;
}
vec3 spectrum(float t) { return 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.0, 0.33, 0.67))); }

vec3 surface(vec3 p, float mu, float foot) {
  vec4 f = field(p);
  vec2 s = silk(p, foot);
  float big = fbm(p * 3.1 + 20.0 + uClock * 0.02, 5);
  float spot = smoothstep(0.28, 0.5, abs(f.w) + 0.25 * big + 0.5 * s.x) * uSpots;
  float plage = smoothstep(0.16, 0.4, abs(f.w) + 0.35 * big + 0.12 * n1(p * 24.0)) * (1.0 - spot);
  // Cells of boiling gas, small enough to say how large it all is.
  float grains = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = i == 0 ? 170.0 : 420.0;
    grains += (0.5 - abs(n1(p * k + uClock * 0.1) + 0.5 * n1(p * k * 2.0))) * show(k * 2.0, foot) * (i == 0 ? 0.5 : 0.4);
  }
  float net = 1.0 - smoothstep(0.0, 0.16, abs(fbm(p * 9.0 + 4.0, 3)));
  float heat = 0.42 + 0.75 * big + 0.95 * s.x + 1.7 * s.y + 1.0 * (grains - 0.3) + 0.8 * plage + 0.13 * net;
  heat = mix(heat, 0.10 + 0.9 * max(s.x + s.y, 0.0), 0.85 * spot);
  // Dark ribbons of cooler gas that hang over it.
  float ribbon = 1.0 - smoothstep(0.0, 0.07, abs(fbm(p * 2.9 + 40.0, 5) + 0.22 * s.x + 0.1 * s.y));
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
    float step1 = (stop - from) / 44.0;
    vec3 sum = vec3(0.0);
    if (b > 0.93 && out1 > 0.0)
      for (int i = 0; i < 44; i++) {
        vec3 q = uEye + ray * (from + (float(i) + 0.5) * step1);
        float r = length(q), high = r - 1.0;
        if (high < 0.0) continue;
        vec3 u = q / r;
        vec3 lean = grad(u * 5.0).xyz * high * 0.9;
        float place = smoothstep(-0.05, 0.42, n1(u * 4.2 + 7.0) + 0.4 * n1(u * 11.0));
        float hair = pow(max(1.0 - 2.4 * abs(n1((u + lean) * 95.0)), 0.0), 3.0) + 0.7 * pow(max(1.0 - 2.4 * abs(n1((u + lean * 1.4) * 230.0)), 0.0), 3.0);
        float low = exp(-high * mix(75.0, 26.0, place));
        sum += smoothstep(0.93, 1.0, b) * (hair * low * 3.2) * step1 * mix(uHot, uRim, clamp(high * 14.0, 0.0, 1.0));
      }
    float high = max(b - 1.0, 0.0);
    // Tongues of fire that stand on the edge, in groups, each torn into threads.
    if (b >= 1.0 && uFlames > 0.0) {
      vec3 u = near / b;
      for (int i = 0; i < 3; i++) {
        float k = float(i);
        float group = smoothstep(0.02, 0.4, n1(u * (5.0 + 3.0 * k) + 7.0 + 9.0 * k) + 0.3 * n1(u * 23.0));
        float tall = (0.012 + 0.16 * group * group) * uFlames * (1.0 - 0.25 * k);
        float up = high / tall;
        if (up > 1.6) continue;
        vec3 q = u * (26.0 + 21.0 * k) + 3.7 * k;
        q += 1.3 * grad(vec3(u * 15.0) + up * 0.7 + k).xyz * up;
        q += u.zxy * (up * 1.5 - uClock);
        float body = fbm(q, 5) + 0.42 - 0.62 * up;
        float line = pow(max(1.0 - 3.4 * abs(fbm(q * 1.7 + 5.0, 4)), 0.0), 3.0);
        float fire = smoothstep(0.0, 0.5, body) * (0.25 + 1.5 * line);
        vec3 tint = mix(uHot * 1.3, uRim, smoothstep(0.0, 0.55, up + 0.4 * (0.5 - body)));
        if (uHolo > 0.0) tint = mix(tint, spectrum(0.5 * up + 0.3 * k + 0.1) * 1.5, 0.8 * uHolo);
        c += fire * tint * (1.1 - 0.2 * k) * uLight * (1.0 - smoothstep(1.0, 1.6, up));
      }
    }
    vec3 halo = uRim * (0.3 * exp(-high * 45.0) + 0.05 * exp(-high * 8.0) + 0.012 / (1.0 + 9.0 * high)) * step(1.0, b);
    if (uHolo > 0.0) {
      vec3 bow = spectrum(high * 7.0 + 0.15 + 0.2 * n1(near * 3.0));
      sum = mix(sum, sum.g * 1.6 * bow + sum * 0.3, 0.75 * uHolo);
      halo += uHolo * 0.14 * bow * exp(-high * 9.0) * step(1.0, b);
    }
    c += (sum + halo) * uLight * 0.8;
  }
  outColor = vec4(c, solid);
}
