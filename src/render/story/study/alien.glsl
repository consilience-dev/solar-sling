// The enemy's metal. vSkin has where a place lies on its plate, in units of 10 m, the plate's lot, and what it is made of. Its small relief
// comes from two pictures (engraved.ts): x and y how the surface leans, z how high it lies, w how open.
varying vec4 vSkin; varying vec3 vShip; varying vec3 vFace;
uniform sampler2D tWorksA, tWorksB, tArmourA, tArmourB, tMetal; uniform vec4 uTile; uniform float uDepth;
float gRough, gMetal, gOpen, gDeep; vec3 gLean, gGlow;
float ph(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pn3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  #define PH(o) ph((i + o).xy + (i + o).z * vec2(37.1, 17.7))
  return mix(mix(mix(PH(vec3(0)), PH(vec3(1,0,0)), f.x), mix(PH(vec3(0,1,0)), PH(vec3(1,1,0)), f.x), f.y),
    mix(mix(PH(vec3(0,0,1)), PH(vec3(1,0,1)), f.x), mix(PH(vec3(0,1,1)), PH(vec3(1,1,1)), f.x), f.y), f.z); }
vec2 leans(vec4 s) { return s.xy * 2.0 - 1.0; }
// `eye`: from the eye to the place. `along`, `across`: the way in which vSkin.x and vSkin.y grow, in the same space.
vec3 alien(vec3 tint, vec3 eye, vec3 out1, vec3 along, vec3 across, float pix) {
  int kind = int(vSkin.w + 0.5); float lot = vSkin.z; vec2 p = vSkin.xy, dx = dFdx(p), dy = dFdy(p);
  vec2 from = vec2(fract(lot * 91.7), fract(lot * 57.3)) * 40.0; bool isAcross = fract(lot * 13.3) > 0.5; vec3 c = tint;
  float a1 = fract(lot * 23.1), a2 = fract(lot * 71.9), a3 = fract(lot * 7.7); gGlow = vec3(0.0); gLean = vec3(0.0); gOpen = 1.0; gDeep = kind == 0 ? 1.0 : 0.0;
  if (isAcross) { p = p.yx; dx = dx.yx; dy = dy.yx; } p += from; vec2 lean = vec2(0.0);
  if (kind == 6) { gRough = 0.6; gMetal = 0.0; gGlow = vec3(1.0); return c; }
  if (kind == 0) { // Machinery: the eye's ray goes down into it, so that near by it is deep and not painted.
    float s = 1.0 / uTile.x; vec2 uv = p * s; dx *= s; dy *= s; float near1 = smoothstep(0.35, 0.06, pix);
    if (near1 > 0.0) {
      vec3 v = vec3(dot(eye, along), dot(eye, across), dot(eye, out1)); if (isAcross) v.xy = v.yx;
      vec2 way = v.xy / max(-v.z, 0.25) * uDepth * near1 * s; float h = 1.0, was = 0.0, last = 0.0;
      for (int i = 0; i < 12; i++) { float t = textureGrad(tWorksA, uv + way * (1.0 - h), dx, dy).z; if (t >= h) { h += (1.0 / 12.0) * clamp((t - h) / max(t - h + last, 1e-4), 0.0, 1.0); break; } last = h - t; h -= 1.0 / 12.0; }
      uv += way * (1.0 - h);
    }
    vec4 a = textureGrad(tWorksA, uv, dx, dy), b = textureGrad(tWorksB, uv, dx, dy); lean = leans(a);
    gOpen = a.w * a.w * mix(0.35, 1.0, smoothstep(0.1, 0.7, a.z)); c *= 0.35 + 1.3 * b.x; gRough = 0.62 - 0.2 * b.x; gMetal = 0.7;
    float some = smoothstep(0.42, 0.62, pn3(vShip * 0.035 + 3.0)), far = textureGrad(tWorksB, uv, dx * 9.0 + 0.02, dy * 9.0 + 0.02).y;
    gGlow = vec3((pow(b.y, 1.3) * 5.0 + far * 0.9 * (0.3 + b.x)) * (0.2 + 0.8 * some));
    float near2 = smoothstep(0.03, 0.008, pix); if (near2 > 0.0) { vec4 f = texture(tWorksA, uv * 7.3); lean += near2 * 0.6 * leans(f); gOpen *= mix(1.0, f.w, near2 * 0.6); }
    vec4 m = texture(tMetal, uv * 2.3); c *= 0.75 + 0.5 * m.x; gRough += 0.35 * (m.x - 0.5);
  } else {
    // Plates. What one sees first is the metal: clouds in its polish, the way it was rolled, stains of heat, hairlines. Its joints are thin and few.
    float s = 1.0 / uTile.y, d1 = kind == 4 ? 0.12 : 0.4; vec4 a = textureGrad(tArmourA, p * s, dx * s, dy * s), b = textureGrad(tArmourB, p * s, dx * s, dy * s);
    vec4 wide = texture(tMetal, p.yx * 0.0071 + lot), mid = texture(tMetal, p * 0.031 + lot * 3.0), fine = texture(tMetal, p * 0.17 + 0.3);
    float tone = b.x - 0.5, show = mix(0.45, 1.0, wide.x), near1 = smoothstep(0.09, 0.02, pix), near2 = smoothstep(0.03, 0.006, pix);
    lean = leans(a) * d1 * show; gOpen = mix(1.0, a.w, d1 * show * 0.8);
    if (near1 > 0.0) { vec4 f = texture(tArmourA, p.yx * s * 3.9 + 0.37); float some = near1 * d1 * smoothstep(0.52, 0.70, mid.x); lean += some * 0.8 * leans(f).yx; gOpen *= mix(1.0, f.w, some * 0.7); }
    // The metal: how polished it is differs more than its colour does.
    float cloud = 0.55 * wide.x + 0.45 * mid.x, roll = mix(mid.y, fine.y, 0.5 * near1) - 0.5, hair = (mid.w * 0.7 + fine.w * near1), grain = (fine.z - 0.5) * near1;
    vec4 tiny = near2 > 0.0 ? texture(tMetal, p * 1.13) : vec4(0.5, 0.5, 0.5, 0.0); grain = mix(grain, tiny.z - 0.5, near2); hair += tiny.w * near2 * 0.6;
    c *= (0.88 + 0.20 * a1) * (1.0 + 0.55 * d1 * tone) * (0.96 + 0.08 * cloud) * (1.0 + 0.05 * roll + 0.10 * grain) * (1.0 + 0.35 * hair);
    vec3 cool = vec3(0.98, 0.99, 1.02), warm = vec3(1.10, 1.0, 0.88); c *= mix(cool, warm, clamp(0.35 + 0.5 * (a2 - 0.5) + 0.8 * (mid.x - 0.5), 0.0, 1.0));
    // Where it once ran hot: straw, then violet, then blue, in soft bands that follow no edge.
    float heat = smoothstep(0.60, 0.92, wide.x + 0.35 * (mid.x - 0.5)) * step(0.8, a3); if (kind == 5) heat = clamp(0.25 + 0.9 * mid.x + 0.03 * vSkin.y, 0.0, 1.0);
    vec3 stain = mix(vec3(1.18, 0.98, 0.70), mix(vec3(0.94, 0.74, 0.86), vec3(0.70, 0.82, 1.16), smoothstep(0.55, 0.95, heat)), smoothstep(0.2, 0.6, heat)); c *= mix(vec3(1.0), stain, min(1.0, heat * 1.6) * (kind == 5 ? 0.9 : 0.55));
    gRough = (kind == 2 ? 0.34 : kind == 4 ? 0.62 : kind == 3 ? 0.52 : 0.46) + 0.08 * (a3 - 0.5) + 0.15 * (cloud - 0.5) + 0.14 * tone * d1 + 0.08 * roll + 0.12 * grain - 0.16 * hair;
    gMetal = kind == 4 ? 0.35 : kind == 3 ? 0.62 : 0.84;
    // Rolled metal draws a highlight out across its lines, and no large plate is quite even.
    lean += vec2(0.012 * (mid.x - 0.5), 0.03 * roll + 0.05 * (wide.x - 0.5)) + 0.05 * grain * vec2(1.0, -1.0);
  }
  if (isAcross) lean = lean.yx; lean *= smoothstep(1.6, 0.2, pix);
  gLean = along * lean.x + across * lean.y; c *= mix(1.0, gOpen, 0.8); gRough = clamp(gRough, 0.22, 1.0); return c;
}
