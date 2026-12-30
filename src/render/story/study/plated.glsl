uniform float uFine, uCell, uWindows, uWear; uniform vec3 uTrim, uGlow; uniform vec4 uTorn[8]; uniform vec3 uStripe, uVisor; uniform vec4 uDoor; uniform float uNeat, uSeam, uPane;
varying vec3 vShip; varying vec3 vFace; varying vec2 vWrap;
float ph(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pn3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  #define PH(o) ph((i + o).xy + (i + o).z * vec2(37.1, 17.7))
  return mix(mix(mix(PH(vec3(0)), PH(vec3(1,0,0)), f.x), mix(PH(vec3(0,1,0)), PH(vec3(1,1,0)), f.x), f.y),
    mix(mix(PH(vec3(0,0,1)), PH(vec3(1,0,1)), f.x), mix(PH(vec3(0,1,1)), PH(vec3(1,1,1)), f.x), f.y), f.z); }
float pf(vec3 p) { return pn3(p) * 0.5 + pn3(p * 2.1 + 3.0) * 0.25 + pn3(p * 4.3 + 7.0) * 0.13 + pn3(p * 8.9 + 1.0) * 0.12; }
// One layer of plates: the way to its nearest edge, and its name.
vec4 plates(vec2 p, vec2 cell) {
  vec2 g = p / cell; float row = floor(g.y); g.x += ph(vec2(row, 3.7)) * 7.0;
  vec2 id = floor(g), f = g - id, size = cell;
  for (int i = 0; i < 2; i++) {
    float h = ph(id * 1.7 + float(i) * 9.1);
    if (h < 0.34) { float s = step(0.5, f.x); f.x = fract(f.x * 2.0); size.x *= 0.5; id += vec2(s * 0.31 + 0.07, 0.0); }
    else if (h > 0.66) { float s = step(0.5, f.y); f.y = fract(f.y * 2.0); size.y *= 0.5; id += vec2(0.0, s * 0.37 + 0.09); }
  }
  vec2 e = (0.5 - abs(f - 0.5)) * size;
  vec2 way = e.x < e.y ? vec2(sign(f.x - 0.5), 0.0) : vec2(0.0, sign(f.y - 0.5));
  return vec4(way * min(e.x, e.y), id.x + id.y * 57.0, 0.0);
}
#ifdef DETAIL
vec2 gLean;
// What is only seen close by. Gives what the colour is multiplied by, and hands on what the shine and the edges need.
// Everything fades before it gets smaller than a dot, or it would flicker as the camera moves.
vec3 detailed(vec2 at, vec3 ship, vec4 big, vec4 fine, bool hasFine, float eBig, float pix, float grime, float dirt, out vec4 tiny, out bool hasTiny, out float streak, out float scratch, out float bolt) {
  float cell = uCell, name = hasFine ? fine.z : big.z;
  // Service hatches: a third, small layer, on some of the plates.
  tiny = plates(at + 7.7, vec2(cell * 0.20, cell * 0.085)); hasTiny = ph(vec2(name, 2.9)) < 0.42;
  float near3 = smoothstep(cell * 0.035, cell * 0.010, pix), eTiny = length(tiny.xy), w3 = cell * 0.0035;
  float k = 1.0;
  if (hasTiny) k *= (1.0 + 0.34 * (ph(vec2(tiny.z, 9.0)) - 0.5) * near3) * (1.0 - 0.6 * near3 * (1.0 - smoothstep(w3, w3 + pix, eTiny)) * min(1.0, 2.0 * w3 / pix));
  // Bolts along the edges of the large plates.
  float away = abs(eBig - cell * 0.045), step1 = cell * 0.075; vec2 along = abs(fract(at / step1) - 0.5) * step1;
  float r = cell * 0.0085, d = length(vec2(away, abs(big.x) > 0.0 ? along.y : along.x));
  bolt = smoothstep(r + pix, r, d) * smoothstep(r * 2.0, r * 0.6, pix); k *= 1.0 - 0.45 * bolt;
  // Years of dust and gas have drawn streaks along the ship, more on some plates than on others.
  float much = 0.35 + 0.65 * ph(vec2(big.z, 31.0)), fall = pn3(vec3(at.x * 0.9, at.y * 13.0, big.z) / cell) * 0.6 + pn3(vec3(at.x * 2.2, at.y * 34.0, big.z + 5.0) / cell) * 0.4 * smoothstep(cell * 0.04, cell * 0.012, pix);
  streak = smoothstep(0.42, 0.85, fall + 0.25 * (dirt - 0.5)) * much; k *= 1.0 - 0.34 * streak * DETAIL;
  // Tiny stones have scratched the paint down to the metal.
  float fly = pn3(vec3(at.x * 5.0 + at.y * 2.0, at.y * 70.0 - at.x * 9.0, 2.0) / cell); scratch = smoothstep(0.86, 0.93, fly) * smoothstep(0.45, 0.65, grime) * smoothstep(cell * 0.016, cell * 0.005, pix);
  k = mix(k, k * 1.7, scratch * 0.6);
  // No two plates were painted on the same day: some are warmer, some colder. And none lies quite flat.
  float tint = ph(vec2(big.z, 41.0)) - 0.5; gLean = (vec2(ph(vec2(name, 51.0)), ph(vec2(name, 53.0))) - 0.5) * 0.10;
  return mix(vec3(1.0), k * vec3(1.0 + 0.16 * tint, 1.0, 1.0 - 0.18 * tint), DETAIL);
}
#endif
