// Gas or flame that shoots out of a hole into empty space: it goes straight, spreads and thins out.
uniform sampler2D tDepth; uniform highp sampler3D tNoise; uniform float uT; uniform vec2 uSize, uRange; uniform vec3 uSun, uFlash, uEye; uniform mat4 viewMatrix;
in vec3 vAt; flat in vec3 vEye; flat in vec4 vShape; flat in vec3 vLook; flat in mat3 vFrame; flat in vec3 vMouth;
out vec4 outColor;
vec3 ramp(float t) {
  return mix(mix(vec3(0.5, 0.03, 0.004), vec3(4.4, 0.75, 0.06), smoothstep(0.0, 0.42, t)), vec3(13.0, 8.4, 4.2), smoothstep(0.4, 1.0, t));
}
void main() {
  float far = vShape.x, mouth = vShape.y, spread = vShape.z, seed = vShape.w, hot = vLook.x, strong = vLook.y, age = vLook.z, dense = vMouth.x;
  vec3 d = normalize(vAt - vEye), o = vEye; float wide = mouth + spread * far;
  vec3 lo = (vec3(-wide, -wide, 0.0) - o) / d, hi = (vec3(wide, wide, far) - o) / d, a3 = min(lo, hi), b3 = max(lo, hi);
  float a = max(max(a3.x, a3.y), max(a3.z, 0.0)), b = min(b3.x, min(b3.y, b3.z));
  float z = texture(tDepth, gl_FragCoord.xy / uSize).r; float n = uRange.x, f = uRange.y;
  float away = z >= 1.0 ? 1e6 : n * f / (f - z * (f - n)); vec3 world = vFrame * d; float ahead = -(mat3(viewMatrix) * world).z;
  b = min(b, away / max(ahead, 1e-3));
  // Only what lies inside its cone, with room to sway, is worth a step.
  float wm = 1.5 * mouth, ws = 1.5 * spread, qa = dot(d.xy, d.xy) - ws * ws * d.z * d.z, m0 = wm + ws * o.z, qb = dot(o.xy, d.xy) - m0 * ws * d.z, qc = dot(o.xy, o.xy) - m0 * m0;
  if (qa > 1e-4) { float root = qb * qb - qa * qc; if (root <= 0.0) discard; root = sqrt(root); a = max(a, (-qb - root) / qa); b = min(b, (-qb + root) / qa); }
  if (b <= a) discard;
  const int STEPS = 24; float dt = (b - a) / float(STEPS), through = 1.0; vec3 light = vec3(0.0);
  float jig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float phase = 0.5 + 0.5 * dot(world, uSun);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = o + d * (a + (float(i) + jig) * dt); float w = mouth + spread * p.z, k = p.z / far, late = 0.0; if (dot(p.xy, p.xy) > 4.0 * w * w) continue;
    // Every bit of it flies straight on, but the torn hole throws it now a little here, now there, in clots with gaps between.
    {
      late = (hot > 0.5 ? (uT - p.z / 11.0) * 1.5 : (uT - p.z / 3.2) * 0.42) + seed; float sways = (hot > 0.5 ? 0.5 : 0.85) * spread * p.z; vec4 sway = texture(tNoise, vec3(late * 0.21, seed, 0.13)), quick = texture(tNoise, vec3(late * 0.9, 0.7, seed));
      p.xy += (vec2(sway.r, quick.r) - 0.5) * vec2(2.6, 1.7) * sways + (vec2(texture(tNoise, vec3(late * 0.21, 0.4, seed)).r, sway.r) - 0.5) * vec2(0.8, 2.6) * sways;
    }
    float r = length(p.xy) / w;
    if (r > 1.0) continue;
    // The gas streams past: noise drawn out along the way it goes.
    float run = hot > 0.5 ? 5.0 : 3.2; vec3 q = vec3(p.xy / (0.6 + w) * 0.42, p.z * (hot > 0.5 ? 0.06 : 0.035) - uT * run * (hot > 0.5 ? 0.26 : 0.05)) + seed;
    vec4 s = texture(tNoise, q), s2 = texture(tNoise, q * 2.7 + 0.3);
    // The clots have ragged fronts, and what is at the side is slower.
    float when = late - 0.5 * r * r + 1.1 * (s.r - 0.5) + 0.5 * (s2.r - 0.5), puff = (hot > 0.5 ? 0.35 : 0.10) + (hot > 0.5 ? 1.5 : 2.3) * smoothstep(0.40, 0.68, 0.6 * texture(tNoise, vec3(when * 0.9, 0.7, seed)).r + 0.4 * texture(tNoise, vec3(when * 2.3, seed, 0.5)).r);
    float torn = clamp((0.55 * s.r + 0.45 * s2.r - 0.5) * (hot > 0.5 ? 3.2 : 2.9) + (hot > 0.5 ? 0.40 : 0.44), 0.0, 1.0);
    float reach = clamp(age * max(run * 2.4, far * 1.1) / far, 0.0, 1.0);
    float body = pow(smoothstep(1.0, 0.0, r + (torn - 0.5) * (hot > 0.5 ? 1.5 : 1.9)), hot > 0.5 ? 1.0 : 1.8) * smoothstep(1.0, 0.45, k / max(reach, 0.02) + (torn - 0.5) * 0.5);
    float thin = hot > 0.5 ? pow(mouth / w, 0.95) : 1.35 * pow(mouth / w, 1.45);
    // It has thinned out to nothing before the sides and the end of its box.
    float m = body * thin * strong * dense * puff * (0.35 + 1.3 * torn) * smoothstep(1.0, 0.75, r) * smoothstep(1.0, hot > 0.5 ? 0.7 : 0.25, k + (hot > 0.5 ? 0.0 : 0.5 * (torn - 0.5)));
    if (hot > 0.5) {
      // A white-hot core close to the hole, tongues of orange further out.
      float heat = clamp(0.55 * exp(-k * 8.0) * (1.0 - r) * strong + (1.25 - 1.0 * k - 0.75 * r * r) * (0.30 + 1.15 * torn) * sqrt(strong), 0.0, 1.0); m *= smoothstep(0.12, 0.5, heat);
      light += through * ramp(heat) * m * dt / mouth * 0.62;
      through *= exp(-m * dt / mouth * 0.30);
    } else {
      float s1 = 1.0 - exp(-m * dt * 1.5);
      vec3 lit = vec3(2.7, 2.9, 3.3) * (0.42 + 1.1 * phase * phase * phase) * (0.7 + 0.5 * s2.r) + uFlash * 0.5;
      light += through * s1 * lit; through *= 1.0 - s1;
    }
  }
  outColor = vec4(light, 1.0 - through);
}
