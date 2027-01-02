// Lays everything that is made of light over the picture: gas, fire, the shield, the beam, the blast.
uniform sampler2D tWorld, tDepth, tSoft, tShade, tHaze; uniform mat4 uUnproject; uniform vec3 uEye, uAhead, uSource, uEnd, uBlastAt, uShieldHit; uniform vec2 uRange;
uniform float uT, uBeam, uShield, uLoad, uGone, uBlast, uGas, uFade, uPress, uSince, uWarp, uShell; uniform vec3 uWarpAt, uWarpWay; uniform vec4 uGlow[6]; uniform vec3 uGlowTint[6]; uniform vec3 uSun; uniform vec4 uSunAt;
in vec2 vUv; out vec4 outColor;
#ifdef STRAIGHT
uniform vec4 uTail, uNozzles[12]; uniform vec3 uDriveWay[3], uRise;
// The cut that the beam has just made: white behind the beam, and soon red. Its vapour lets it be seen over the edge.
vec3 tail(vec3 o, vec3 d, float depth) {
  vec3 q = toLine(o, d, uEnd + uRise, uTail.xyz + uRise); if (q.y > depth) return vec3(0.0);
  float s = q.x / 0.12, uneven = 0.65 + 0.7 * n1(vec3(q.z * 26.0, 3.0, 5.0)), hot = 1.0 - q.z;
  return mix(vec3(2.4, 0.25, 0.04), vec3(9.0, 5.2, 2.4), hot * hot) * (exp(-s * s * 2.0) + 0.16 * exp(-s * 0.5)) * hot * uneven * uTail.w;
}
// One engine: white-hot at the nozzle, a thin, wide cone behind it that is soon too thin to be seen.
vec3 plume(vec3 o, vec3 d, float depth, vec4 at, vec3 way) {
  const float LONG = 1.35, MOUTH = 0.022;
  vec3 q = toLine(o, d, at.xyz, at.xyz + way * LONG); if (q.y > depth) return vec3(0.0);
  float w = MOUTH + 0.2 * LONG * q.z, s = q.x / w, thin = MOUTH / w;
  return (vec3(0.35, 0.75, 1.6) * exp(-s * s * 2.2) * pow(thin, 1.5) * (1.0 - q.z) * (1.0 - q.z) * 1.3 + vec3(5.0, 6.5, 9.0) * exp(-pow(q.x / MOUTH, 2.0)) * exp(-q.z * 60.0)) * at.w;
}
#endif
vec3 shieldNow(vec3 o, vec3 d, float depth) {
  vec3 c = vec3(0.0, 0.0, -1.0), r = vec3(8.8, 5.1, 22.5), oo = (o - c) / r, dd = d / r; float l = length(dd); dd /= l;
  vec2 t = ballHit(oo, dd, vec3(0.0), 1.0); vec3 sum = vec3(0.0); if (t.x > 1e8) return sum;
  vec3 hit = normalize((uShieldHit - c) / r), e1 = normalize(cross(hit, vec3(0.0, 1.0, 0.1))), e2 = cross(e1, hit);
  float since = uSince;
  for (int i = 0; i < 2; i++) {
    float at = i == 0 ? t.x : t.y; if (at < 0.0 || at / l > depth) continue;
    vec3 p = oo + dd * at; float far = acos(clamp(dot(p, hit), -1.0, 1.0)); vec2 g = vec2(dot(p, e1), dot(p, e2)) * 26.0;
    // The warning shot lights a band that bends down over both flanks, not a plate that floats above the ship.
    float weak = smoothstep(0.62, 0.40, uLoad) * step(uGone, 0.0); vec2 band = vec2(atan(p.x, p.y) - atan(hit.x, hit.y), p.z - hit.z);
    far = mix(far, length(band * vec2(0.36, 1.15)), weak); g = mix(g, band * vec2(9.0, 26.0), weak);
    // Cells show only close to the hit, and thinly.
    float cell1 = at / l * 0.004; float line = (1.0 - smoothstep(0.012, 0.05 + 0.5 * cell1, hexEdge(g))) * smoothstep(0.34, 0.10, cell1) * exp(-pow(far / (0.42 + 0.25 * uLoad), 2.0)) * smoothstep(0.02, 0.0, uGone);
    float ring = 0.18 + 0.52 * min(since, 1.0) + 0.05 * sin(since * 9.0), wide = 0.75 + 0.9 * uLoad;
    // Ripples run out from the hit: bright at their front, fading behind it, and their front is never a clean circle.
    float bent = far + 0.16 * n1(p * 3.3 + 1.0) + 0.05 * n1(p * 11.0), run = fract(since * 0.9), f0 = bent - ring, f1 = bent - run * 1.5;
    float wave = (f0 > 0.0 ? exp(-f0 / (0.05 * wide)) + 0.34 * exp(-f0 / (0.42 * wide)) * smoothstep(-0.25, 0.45, n1(p * vec3(2.6, 7.0, 6.0) + vec3(0.0, since * 1.4, 0.0))) : exp(f0 / (0.22 * wide))) + 0.9 * (f1 > 0.0 ? exp(-f1 / 0.035) : exp(f1 / 0.20)) * pow(1.0 - run, 1.6);
    float core = exp(-pow(far / (0.35 * wide), 2.0));
    float n = fbm(p * 5.0 + 3.0, 4), fleck = 0.35 + 1.3 * max(0.0, n + 0.35);
    // It is only there where it is hit: a torn field round that place, about a third of the ship long, that goes in patches.
    float after = uGone > 0.0 ? 0.0 : (0.40 + 0.60 * (1.0 - uShield)) * smoothstep(0.6, 0.1, uPress), tear = 0.5 * n1(p * 4.6 + 9.0) + 0.3 * n1(p * 12.0 + 1.0) + 0.2 * n1(p * 31.0);
    float field = smoothstep(0.0, 0.16, 0.52 + 2.4 * smoothstep(0.45, 0.95, uLoad) - far + 0.62 * tear) * smoothstep(after - 0.12, after + 0.10, 0.62 + 0.8 * n1(p * 7.0 + 4.0));
    float rim = 0.55 + 0.7 * pow(1.0 - abs(dot(normalize(p / r), d)), 2.0);
    // It goes white from the beam outward as it is overloaded. Then it tears: a ragged hole runs outward, its edge flares, and nothing stays behind.
    float white = smoothstep(0.25, -0.15, far - uLoad * 2.1);
    float rag = 0.34 * n1(p * 4.2 + 5.0) + 0.20 * n1(p * 11.0) + 0.10 * n1(p * 27.0), hole = far + rag - uGone * 3.6 + 0.12, patchy = uGone > 0.0 ? smoothstep(0.0, 0.05, hole) : 1.0;
    float edge = uGone > 0.0 ? patchy * exp(-max(hole, 0.0) / 0.045) * smoothstep(-0.2, 0.35, n1(p * 9.0 + 2.0)) * smoothstep(1.0, 0.55, uGone) : 0.0;
    // Cracks run ahead of the tear, away from the hit, forking as they go.
    vec2 round1 = normalize(g + 1e-4); float split = abs(n1(vec3(round1 * (3.2 + 2.4 * far), 7.0) + 0.22 * vec3(n1(p * 9.0), n1(p * 9.0 + 3.0), 0.0)));
    float thread = uGone > 0.0 ? patchy * pow(1.0 - min(1.0, split * (9.0 + 10.0 * far)), 3.0) * smoothstep(-0.1, 0.4, n1(p * 5.0 + 8.0)) * exp(-max(hole, 0.0) / 0.30) * smoothstep(1.0, 0.4, uGone)
      : pow(1.0 - min(1.0, split * (9.0 + 10.0 * far)), 3.0) * smoothstep(-0.25, 0.3, n1(p * 5.0 + 8.0)) * smoothstep(0.0, 0.25, (uLoad - 0.72) * 5.0 - far) * 2.2;
    vec3 tint = mix(mix(vec3(0.16, 0.55, 1.6), vec3(0.20, 1.12, 1.42), weak), vec3(0.75, 1.25, 2.3), white * smoothstep(2.2, 0.3, far) * (1.0 - 0.9 * weak * smoothstep(0.02, 0.30, far)));
    sum += (tint * (wave + 1.5 * core * uPress + 0.42 * white + 0.5 * smoothstep(0.6, 1.0, uLoad) * exp(-far * far * 2.2)) * fleck * rim * (0.13 + 0.75 * line) * (1.0 + 1.5 * weak) + vec3(1.2, 1.7, 2.4) * exp(-pow(far / (0.09 * wide), 2.0)) * 2.0 * uPress + vec3(1.0, 1.6, 2.6) * (0.8 * edge + 0.45 * thread)) * patchy * field;
  }
  return sum * uShield;
}
#ifdef FIGHT
uniform mat4 uShipFrom; uniform vec4 uHits[12], uTheir[8], uClawAt; uniform float uWorn, uDrive;
// Small hits on a shield: each lights only the skin round it, a ring runs out and thins, and cells show for a moment.
// `size` is how large one is, in the scene's units. What is worn stays torn for longer, and lets go in rags.
vec3 struck(vec3 p, vec3 rayWay, vec3 out1, vec4 hit, float size, float worn) {
  float age = hit.w; if (age < 0.0) return vec3(0.0);
  vec3 q = (p - hit.xyz) / size; float far = length(q), most = 1.1 + 3.2 * age + 1.2 * worn; if (far > most * 1.7) return vec3(0.0);
  float torn = 0.6 * n1(p / size * 1.3 + hit.xyz) + 0.35 * n1(p / size * 3.7 + 4.0) + 0.2 * n1(p / size * 9.0), bent = far * (1.0 + 0.35 * torn), front = bent - (0.25 + 3.4 * (1.0 - exp(-age * 2.6)));
  float fade = pow(1.0 - age, 2.2), ring = (front > 0.0 ? exp(-front * 7.0) : exp(front * 1.5)) * fade, core = exp(-far * far * 1.6) * exp(-age * 9.0);
  vec3 e1 = normalize(cross(out1, vec3(0.0, 1.0, 0.1))), e2 = cross(e1, out1); vec2 g = vec2(dot(q, e1), dot(q, e2)) * 2.4;
  float line = (1.0 - smoothstep(0.02, 0.10, hexEdge(g))) * exp(-far * 0.55) * fade, rim = 0.5 + 1.1 * pow(1.0 - abs(dot(out1, rayWay)), 2.0);
  float rags = mix(1.0, smoothstep(-0.05, 0.25, torn + 0.25 - 0.5 * age), worn);
  // Where it is worn, bright cracks stay behind in it.
  float crack = pow(max(0.0, 1.0 - abs(n1(q * 0.8 + hit.xyz)) * 9.0), 3.0) * exp(-far * 0.7) * worn * pow(1.0 - age, 1.2);
  return (vec3(0.16, 0.55, 1.6) * (0.8 * ring + 1.5 * line) * rim + vec3(1.2, 1.8, 2.8) * (2.6 * core + 1.1 * crack)) * rags;
}
vec3 fight(vec3 o, vec3 d, float depth) {
  vec3 sum = vec3(0.0); if (uClawAt.w <= 0.0) return sum;
  vec3 c = vec3(0.0, 0.0, -1.0), r = vec3(8.8, 5.1, 22.5), o1 = (uShipFrom * vec4(o, 1.0)).xyz, d1 = mat3(uShipFrom) * d;
  vec3 oo = (o1 - c) / r, dd = d1 / r; float l = length(dd); vec2 t = ballHit(oo, dd / l, vec3(0.0), 1.0);
  if (t.x < 1e8) for (int i = 0; i < 2; i++) {
    float at = (i == 0 ? t.x : t.y) / l; if (at < 0.0 || at > depth) continue;
    vec3 p = o1 + d1 * at, out1 = normalize((p - c) / (r * r));
    for (int j = 0; j < 12; j++) sum += struck(p, d1, out1, uHits[j], 1.15, uWorn);
    // As it weakens, all of it shows for a blink with every hit.
    if (uHits[0].w >= 0.0) sum += vec3(0.16, 0.55, 1.6) * uWorn * uWorn * 0.22 * exp(-uHits[0].w * 16.0) * pow(1.0 - abs(dot(out1, d1)), 2.0) * smoothstep(0.1, 0.5, n1(p * vec3(0.7, 0.9, 0.35) + uHits[0].w * 2.0)) * (1.0 - smoothstep(0.03, 0.12, hexEdge(vec2(atan(p.x, p.y) * 7.0, p.z) * 1.2)));
  }
  vec2 far = ballHit(o, d, uClawAt.xyz, uClawAt.w);
  if (far.x < 1e8) for (int i = 0; i < 2; i++) {
    float at = i == 0 ? far.x : far.y; if (at < 0.0 || at > depth) continue;
    vec3 p = o + d * at - uClawAt.xyz; for (int j = 0; j < 8; j++) sum += struck(p, d, p / uClawAt.w, uTheir[j], 13.0, 0.0) * vec3(3.4, 0.42, 0.16);
  }
  // Her engines push: white-hot at each nozzle, and a wide cone behind it that is soon too thin to be seen.
  const vec3 AT[6] = vec3[6](vec3(-2.3, 1.05, 18.1), vec3(2.3, 1.05, 18.1), vec3(-2.3, -1.2, 18.1), vec3(2.3, -1.2, 18.1), vec3(-5.9, 0.1, 18.0), vec3(5.9, 0.1, 18.0));
  if (uDrive > 0.0) for (int i = 0; i < 6; i++) {
    float mouth = i < 4 ? 0.85 : 0.55; vec3 q = toLine(o1, d1, AT[i], AT[i] + vec3(0.0, 0.0, 26.0 * mouth)); if (q.y > depth) continue;
    float w = mouth * (0.8 + 7.0 * q.z), s = q.x / w, thin = mouth / w;
    sum += (vec3(0.35, 0.75, 1.6) * exp(-s * s * 2.2) * pow(thin, 1.4) * (1.0 - q.z) * (1.0 - q.z) * 1.1 + vec3(5.0, 6.5, 9.0) * 0.4 * exp(-pow(q.x / mouth * 1.8, 2.0)) * exp(-q.z * 60.0)) * uDrive;
  }
  return sum;
}
#endif
// The claw drops out of warp: a line of light, a flash, and a ring that runs out from the place where it stops.
vec3 warpLight(vec3 o, vec3 d, float depth) {
  vec3 c = vec3(0.0); float age = uWarp;
  c += beam(o, d, 1e9, uWarpAt - uWarpWay * 14000.0, uWarpAt, 9.0 * exp(-age * 6.0) + 0.5, vec3(1.5, 0.6, 0.6)) * exp(-age * 6.0) * 1.5;
  c += flare(o, d, 1e9, uWarpAt, 150.0 * exp(-age * 3.0) + 20.0, vec3(4.6, 3.4, 3.6)) * exp(-age * 11.0) * 5.0;
  float k = dot(d, uWarpWay), t = dot(uWarpAt - o, uWarpWay) / k;
  if (t > 0.0 && t < depth) {
    vec3 p = o + d * t - uWarpAt; float r = length(p), far = 2600.0 * (1.0 - exp(-age * 1.1)) + 120.0, w = 40.0 + 260.0 * age;
    float n = fbm(normalize(p + 0.01) * 3.0 + vec3(0.0, 0.0, age * 0.2), 4), s = (r - far * (1.0 + 0.035 * n)) / w;
    // Thin gas that is lit for a moment: torn, and never a drawn ring.
    float rags = fbm(vec3(p.xy, p.z + 300.0) / (far * 0.55 + 90.0) * 3.0, 4); c += vec3(1.5, 0.34, 0.20) * exp(-abs(s) * (s > 0.0 ? 2.2 : 0.45)) * pow(max(0.0, 0.25 + 1.5 * n + 0.8 * rags), 2.0) * 1.1 * pow(max(0.0, 0.1 + 1.5 * n1(normalize(p + 0.01) * 0.9 + 5.0)), 1.5) * exp(-age * 3.0);
  }
  // Scraps of light that it dragged along, drawn out along its way.
  vec3 q = toLine(o, d, uWarpAt - uWarpWay * 9000.0, uWarpAt); vec3 near0 = o + d * q.y - uWarpAt; vec3 side = near0 - uWarpWay * dot(near0, uWarpWay);
  vec3 round2 = normalize(side + 0.01); float ray = pow(max(0.0, 0.52 + 0.75 * n1(round2 * 3.1 + 4.0)), 9.0) * pow(max(0.0, 0.5 + n1(round2 * 34.0)), 3.0) * (0.25 + 1.5 * max(0.0, fbm(vec3(round2.xy * 14.0, q.x / 260.0), 3) + 0.25));
  if (q.y < 1e8) c += vec3(1.8, 0.5, 0.35) * ray * exp(-pow(q.x / 420.0, 2.0)) * smoothstep(30.0, 200.0, q.x) * exp(-age * 2.6) * step(1500.0, depth);
  return c;
}
void main() {
  vec4 near = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(near.xyz / near.w - uEye), o = uEye;
  float z = texture(tDepth, vUv).r, depth = z >= 1.0 ? 1e6 : uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x)) / dot(d, uAhead);
  // Space itself is pushed aside for a moment where the claw comes through.
  vec2 seen = vUv;
  if (uWarp > -1.6 && uWarp < 2.0 && depth > 1500.0) {
    vec3 way = uWarpAt - o; vec3 off = d - normalize(way) * dot(d, normalize(way)); float a = length(off), lead = clamp(1.0 + uWarp / 1.6, 0.0, 1.0), at = uWarp < 0.0 ? 0.03 + 0.17 * lead * lead : 0.12 + 1.1 * uWarp;
    float push = (uWarp < 0.0 ? 0.16 * lead * lead * (1.0 + 0.12 * sin(uWarp * 34.0) * lead) : 0.07 * exp(-uWarp * 2.4)) * exp(-pow((a - at) / (0.09 + 0.10 * max(uWarp, 0.0)), 2.0));
    vec4 there = inverse(uUnproject) * vec4(o + (d - off / max(a, 1e-4) * push) * 5000.0, 1.0); vec2 to = there.xy / there.w * 0.5 + 0.5; vec2 px = 1.5 / vec2(textureSize(tDepth, 0));
    if (min(min(texture(tDepth, to + px).r, texture(tDepth, to - px).r), min(texture(tDepth, to + px * vec2(1.0, -1.0)).r, texture(tDepth, to - px * vec2(1.0, -1.0)).r)) >= 1.0) seen = to;
  }
  vec3 c = texture(tWorld, seen).rgb;
  // A point of light grows where it will come out. Only the bent stars show the hole round it.
  if (uWarp > -1.6 && uWarp < 0.0) {
    vec3 way = normalize(uWarpAt - o); float lead = 1.0 + uWarp / 1.6, a = acos(clamp(dot(d, way), -1.0, 1.0)), rim = 0.03 + 0.17 * lead * lead;
    c *= 1.0 - 0.55 * lead * lead * smoothstep(rim * 1.05, rim * 0.5, a) * step(1500.0, depth);
    c += step(1500.0, depth) * (vec3(3.0, 1.6, 1.5) * lead * lead * lead * exp(-pow(a / (0.004 + 0.010 * lead * lead), 2.0)));
  }
  // Corners where little light comes. What shines by itself keeps its light.
  float corner = texture(tShade, vUv).r, bright = max(c.r, max(c.g, c.b)); c *= mix(corner, 1.0, smoothstep(0.35, 1.4, bright));
  if (uShield > 0.0) c += shieldNow(o, d, depth);
#ifdef FIGHT
  c += fight(o, d, depth);
#endif
  vec4 soft = texture(tSoft, vUv); c = c * (1.0 - soft.a) + soft.rgb;
  // The sun itself, unless something stands before it.
  float near1 = dot(d, uSun);
  if (near1 > 0.8) {
    vec4 s = uSunAt; float open = 0.0;
    if (s.z > 0.0) for (int i = 0; i < 9; i++) open += step(1.0, texture(tDepth, s.xy + vec2(i % 3 - 1, i / 3 - 1) * 0.004).r) / 9.0;
    float off = acos(min(near1, 1.0));
    c += step(1.0, z) * vec3(60.0, 55.0, 46.0) * smoothstep(0.0125, 0.0110, off) + open * (vec3(2.2, 1.7, 1.1) * exp(-off * 34.0) + vec3(0.13, 0.085, 0.05) * exp(-off * 9.0) * smoothstep(0.64, 0.4, off));
  }
  if (uWarp > 0.0 && uWarp < 5.0) c += warpLight(o, d, depth);
  if (uBeam > 0.0) c += beam(o, d, depth, uSource, uEnd, 0.22 * (0.92 + 0.16 * sin(uT * 70.0)), vec3(2.2, 0.22, 0.08)) * uBeam;
#ifdef STRAIGHT
  if (uTail.w > 0.0) c += tail(o, d, depth);
  for (int i = 0; i < 12; i++) if (uNozzles[i].w > 0.0) c += plume(o, d, depth, uNozzles[i], uDriveWay[i / 4]);
#endif
  for (int i = 0; i < 6; i++) if (uGlow[i].w > 0.0) c += flare(o, d, depth, uGlow[i].xyz, uGlow[i].w, uGlowTint[i]);
  if (uBlast > 0.0) {
    // The gas spreads as a smooth ball that can be seen through, white, then orange, then nothing.
    vec4 haze = texture(tHaze, vUv); float far = gasFar(uBlast), thick = 0.16 + 0.10 * uBlast; vec3 q = uBlastAt - o; float t = dot(q, d); vec3 mid = d * t - q; float s = length(mid) / far;
    vec2 h = ballHit(o, d, uBlastAt, far), g = ballHit(o, d, uBlastAt, far * (1.0 - thick)); float a = max(h.x, 0.0), b = min(h.y, depth);
    if (b > a && uBlast < 2.6 && s < 1.0 && uGas > 0.0) {
      float path = (b - a) / far; if (g.x < 1e8) path -= 0.985 * max(0.0, min(g.y, b) - max(g.x, a)) / far;
      // Where something stands in it, one sees the gas up to there.
      float torn = b < h.y ? gasRag((o + d * b - uBlastAt) / far, uBlast) : haze.r;
      torn = max(0.0, torn - 0.35) * 1.5 * smoothstep(1.0, 0.55, s); float heat = exp(-uBlast * 1.35); vec3 tint = mix(vec3(0.55, 0.10, 0.03), mix(vec3(2.6, 0.75, 0.16), vec3(5.0, 4.2, 3.4), smoothstep(0.35, 1.0, heat)), smoothstep(0.0, 0.42, heat));
      c += tint * path * torn * (1.1 * heat + 0.16 * exp(-uBlast * 0.6)) * mix(0.07, 0.75, smoothstep(4.0, 45.0, h.x)) * uGas * smoothstep(2.6, 0.9, uBlast);
    }
    // A thin shell of light and dust runs out from it, brightest along its edge, and goes past us.
    if (uBlast < 3.6) {
      // Torn at its edge: some of it runs ahead.
      float out0 = uShell * uBlast; vec3 side = mid / (length(mid) + 0.25 * out0);
      // It is dark long before it ends, once it is past us, and off to the side there is none of it: no need to work it out.
      float seen1 = exp(-uBlast * 0.75 - max(0.0, out0 * 0.78 - length(q)) / 3.2);
      if (length(mid) < out0 * 1.22 && seen1 > 1e-4) {
      float ahead = haze.g, whole = haze.b, out1 = out0 * (1.0 + 0.22 * ahead); vec2 h1 = ballHit(o, d, uBlastAt, out1), g1 = ballHit(o, d, uBlastAt, out1 * mix(0.86, 0.96, whole));
      float a1 = max(h1.x, 0.0), b1 = min(h1.y, depth);
      if (h1.x < 1e8 && b1 > a1 && (whole > 0.0 || out1 > length(q))) {
        float path = b1 - a1; if (g1.x < 1e8) path -= max(0.0, min(g1.y, b1) - max(g1.x, a1));
        // Seen face on it is hardly there. Once it is past us only its light is left for a moment.
        float edge1 = min(path / (0.2 * out1 + 1.0), 1.4), past = max(0.0, out1 - length(o - uBlastAt));
        float dust = h1.y < depth ? haze.a : shellDust(normalize(o + d * a1 - uBlastAt), side, length(mid) / out0, past);
        c += mix(vec3(0.6, 0.8, 1.4), vec3(1.7, 1.0, 0.5), smoothstep(0.1, 1.0, uBlast)) * dust * edge1 * edge1 * edge1 * exp(-uBlast * 0.75 - past / 3.2) * smoothstep(1.0, 0.82, length(mid) / out1 + 0.10 * n1(side * 7.0)) * mix(1.15 * whole * whole * whole, 0.16, smoothstep(0.0, 4.0, past));
      }
      }
    }
    float flash = exp(-uBlast * 7.0); c += mix(vec3(1.0, 0.55, 0.22), vec3(1.0, 0.95, 0.88), exp(-uBlast * 7.0)) * (3.0 * exp(-uBlast * 22.0) + flash * (60.0 * exp(-s * far * 0.10)) + 9.0 * exp(-uBlast * 2.4) * exp(-s * far * 0.16));
  }
  outColor = vec4(min(c, vec3(300.0)) * uFade, 1.0);
}
