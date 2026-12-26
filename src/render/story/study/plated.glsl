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
