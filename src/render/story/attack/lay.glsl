// Lays everything that is made of light over the picture: gas, fire, the shield, the beam, the blast.
uniform sampler2D tWorld, tDepth, tSoft, tShade; uniform mat4 uUnproject; uniform vec3 uEye, uAhead, uSource, uEnd, uBlastAt, uShieldHit; uniform vec2 uRange;
uniform float uT, uBeam, uShield, uLoad, uGone, uBlast, uGas, uFade; uniform vec4 uGlow[6]; uniform vec3 uGlowTint[6]; uniform vec3 uSun; uniform vec4 uSunAt;
in vec2 vUv; out vec4 outColor;
vec3 shieldNow(vec3 o, vec3 d, float depth) {
  vec3 c = vec3(0.0, 0.0, -1.0), r = vec3(10.5, 9.5, 25.0), oo = (o - c) / r, dd = d / r; float l = length(dd); dd /= l;
  vec2 t = ballHit(oo, dd, vec3(0.0), 1.0); vec3 sum = vec3(0.0); if (t.x > 1e8) return sum;
  vec3 hit = normalize((uShieldHit - c) / r), e1 = normalize(cross(hit, vec3(0.0, 1.0, 0.1))), e2 = cross(e1, hit);
  float since = uT - 18.4;
  for (int i = 0; i < 2; i++) {
    float at = i == 0 ? t.x : t.y; if (at < 0.0 || at / l > depth) continue;
    vec3 p = oo + dd * at; float far = acos(clamp(dot(p, hit), -1.0, 1.0)); vec2 g = vec2(dot(p, e1), dot(p, e2)) * 26.0;
    float line = 1.0 - smoothstep(0.02, 0.09, hexEdge(g));
    float ring = 0.18 + 0.36 * min(since, 1.0) + 0.05 * sin(since * 9.0), wide = 0.75 + 0.9 * uLoad;
    float wave = exp(-pow((far - ring) / (0.10 * wide), 2.0)) + 0.6 * exp(-pow((far - fract(since * 0.9) * 1.7) / 0.07, 2.0)) * (1.0 - 0.5 * fract(since * 0.9));
    float core = exp(-pow(far / (0.35 * wide), 2.0));
    float n = fbm(p * 5.0 + 3.0, 4), fleck = 0.35 + 1.3 * max(0.0, n + 0.35);
    float rim = 0.25 + 1.6 * pow(1.0 - abs(dot(normalize(p / r), d)), 2.0);
    // It goes white from the beam outward as it is overloaded, then goes out in patches.
    float white = smoothstep(0.25, -0.15, far - uLoad * 2.1), patchy = smoothstep(-0.10, 0.02, n * 0.9 + 0.55 - uGone * 1.25);
    float edge = patchy * (1.0 - smoothstep(0.02, 0.16, n * 0.9 + 0.55 - uGone * 1.25)) * step(0.01, uGone);
    vec3 tint = mix(vec3(0.16, 0.55, 1.6), vec3(0.75, 1.25, 2.3), white * smoothstep(2.2, 0.3, far));
    sum += (tint * (wave + 1.5 * core + 0.42 * white) * fleck * rim * (0.16 + 1.5 * line) + vec3(1.2, 1.7, 2.4) * exp(-pow(far / (0.09 * wide), 2.0)) * 2.0 + vec3(1.0, 1.6, 2.6) * edge * line * 1.6) * patchy;
  }
  return sum * uShield;
}
void main() {
  vec4 near = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(near.xyz / near.w - uEye), o = uEye;
  float z = texture(tDepth, vUv).r, depth = z >= 1.0 ? 1e6 : uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x)) / dot(d, uAhead);
  vec3 c = texture(tWorld, vUv).rgb;
  // Corners where little light comes. What shines by itself keeps its light.
  float corner = texture(tShade, vUv).r, bright = max(c.r, max(c.g, c.b)); c *= mix(corner, 1.0, smoothstep(0.35, 1.4, bright));
  if (uShield > 0.0) c += shieldNow(o, d, depth);
  vec4 soft = texture(tSoft, vUv); c = c * (1.0 - soft.a) + soft.rgb;
  // The sun itself, unless something stands before it.
  float near1 = dot(d, uSun);
  if (near1 > 0.8) {
    vec4 s = uSunAt; float open = 0.0;
    if (s.z > 0.0) for (int i = 0; i < 9; i++) open += step(1.0, texture(tDepth, s.xy + vec2(i % 3 - 1, i / 3 - 1) * 0.004).r) / 9.0;
    float off = acos(min(near1, 1.0));
    c += step(1.0, z) * vec3(60.0, 55.0, 46.0) * smoothstep(0.0125, 0.0110, off) + open * (vec3(2.2, 1.7, 1.1) * exp(-off * 34.0) + vec3(0.13, 0.085, 0.05) * exp(-off * 9.0) * smoothstep(0.64, 0.4, off));
  }
  if (uBeam > 0.0) c += beam(o, d, depth, uSource, uEnd, 0.22 * (0.92 + 0.16 * sin(uT * 70.0)), vec3(2.2, 0.22, 0.08)) * uBeam;
  for (int i = 0; i < 6; i++) if (uGlow[i].w > 0.0) c += flare(o, d, depth, uGlow[i].xyz, uGlow[i].w, uGlowTint[i]);
  if (uBlast > 0.0) {
    // The gas spreads as a smooth ball that can be seen through, white, then orange, then nothing.
    float far = 95.0 * (1.0 - exp(-uBlast * 0.75)) + 3.0, thick = 0.16 + 0.10 * uBlast; vec3 q = uBlastAt - o; float t = dot(q, d); vec3 mid = d * t - q; float s = length(mid) / far;
    vec2 h = ballHit(o, d, uBlastAt, far), g = ballHit(o, d, uBlastAt, far * (1.0 - thick)); float a = max(h.x, 0.0), b = min(h.y, depth);
    if (b > a) {
      float path = (b - a) / far; if (g.x < 1e8) path -= 0.985 * max(0.0, min(g.y, b) - max(g.x, a)) / far;
      vec3 way = (o + d * (b < h.y ? b : max(a, 0.0)) - uBlastAt) / far; float torn = 0.72 + 0.9 * fbm(way * 2.4 + vec3(0.0, 0.0, uBlast * 0.12), 4) + 0.5 * ridge(way * 3.1 + 2.0, 4);
      float heat = exp(-uBlast * 1.35); vec3 tint = mix(vec3(0.55, 0.10, 0.03), mix(vec3(2.6, 0.75, 0.16), vec3(5.0, 4.2, 3.4), smoothstep(0.35, 1.0, heat)), smoothstep(0.0, 0.42, heat));
      c += tint * path * torn * (1.1 * heat + 0.16 * exp(-uBlast * 0.6)) * mix(0.07, 0.75, smoothstep(4.0, 45.0, h.x)) * uGas * smoothstep(5.2, 2.0, uBlast);
    }
    float flash = exp(-uBlast * 9.0); c += mix(vec3(1.0, 0.55, 0.22), vec3(1.0, 0.95, 0.88), exp(-uBlast * 7.0)) * (3.0 * exp(-uBlast * 22.0) + flash * (60.0 * exp(-s * far * 0.10)) + 9.0 * exp(-uBlast * 2.4) * exp(-s * far * 0.16));
  }
  outColor = vec4(min(c, vec3(300.0)) * uFade, 1.0);
}
