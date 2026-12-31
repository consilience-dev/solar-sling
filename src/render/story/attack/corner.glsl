// How much of the open sky each place sees, from the depth of the picture alone, at half size.
uniform sampler2D tDepth; uniform vec2 uRange, uTan, uTexel; uniform float uPixels;
in vec2 vUv; out vec4 outColor;
float away(vec2 uv) { float z = texture(tDepth, uv).r; return z >= 1.0 ? 1e6 : uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x)); }
vec3 at(vec2 uv, float w) { return vec3((uv * 2.0 - 1.0) * uTan * w, -w); }
// A dot of this picture lies between four of the deep one. It takes one and the same of them each time, or smooth surfaces get stripes.
vec2 snap(vec2 uv) {
#ifdef SMOOTH
  vec2 s = vec2(textureSize(tDepth, 0)); return (floor(uv * s + 0.25) + 0.5) / s;
#else
  return uv;
#endif
}
#ifdef NEAREST_SIDE
// How the surface runs, from a little way off on both sides, as the depth has steps far away. Where it ends on one side, the other
// side alone tells, so that no edge gives a false slope and dark dashes.
vec3 along(vec2 uv, vec2 by, vec3 p) {
  float w = -p.z, a = away(uv - by), b = away(uv + by); vec3 l = p - at(uv - by, a), r = at(uv + by, b) - p;
  return abs(a + b - 2.0 * w) < 0.5 * (length(l.xy) + length(r.xy)) ? l + r : abs(a - w) < abs(b - w) ? l : r;
}
#endif
void main() {
  vec2 here = snap(vUv); float w = away(here); if (w > 2500.0) { outColor = vec4(1.0); return; }
  vec3 p = at(here, w);
#ifdef NEAREST_SIDE
  vec2 dot2 = 6.0 / vec2(textureSize(tDepth, 0)); vec3 n = normalize(cross(along(here, vec2(dot2.x, 0.0), p), along(here, vec2(0.0, dot2.y), p)));
#else
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
#endif
  // The reach grows with distance, so that ships of 400 m and of 6 km both get some.
  float reach = clamp(w * 0.03, 0.35, 16.0), size = min(reach / (w * uTan.y) * 0.5, 0.12);
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0), a = turn + float(i) * 2.399963; vec2 uv = snap(vUv + vec2(cos(a) * uTan.y / uTan.x, sin(a)) * r * size);
    vec3 q = at(uv, away(uv)) - p; float l = length(q); sum += max(0.0, dot(q, n) / l - 0.12) * smoothstep(reach * 1.6, reach * 0.4, l);
  }
  outColor = vec4(max(0.12, 1.0 - 2.1 * sum / 12.0));
}
