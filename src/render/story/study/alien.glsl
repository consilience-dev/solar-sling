// The enemy's metal. vSkin has where a place lies on its plate, in units of 10 m, the plate's lot, and what it is made of. Its small relief
// comes from two pictures (engraved.ts): x and y how the surface leans, z how high it lies, w how open.
varying vec4 vSkin; varying vec3 vShip; varying vec3 vFace;
uniform sampler2D tWorksA, tWorksB, tArmourA, tArmourB; uniform vec4 uTile; uniform float uDepth;
float gRough, gMetal, gOpen; vec3 gLean, gGlow;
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
  float a1 = fract(lot * 23.1), a2 = fract(lot * 71.9), a3 = fract(lot * 7.7); gGlow = vec3(0.0); gLean = vec3(0.0); gOpen = 1.0;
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
  } else {
    // Plates: joints and hatches in three sizes, the finer the nearer one comes. Each plate is of its own alloy.
    float s = 1.0 / uTile.y, d1 = kind == 4 ? 0.25 : 1.0; vec4 a = textureGrad(tArmourA, p * s, dx * s, dy * s), b = textureGrad(tArmourB, p * s, dx * s, dy * s);
    lean = leans(a) * d1; float line = mix(1.0, a.w, d1), tone = b.x - 0.5; gOpen = line;
    float near1 = smoothstep(0.10, 0.03, pix); if (near1 > 0.0) { vec2 q = p.yx * s * 4.7 + 0.37; vec4 f = textureGrad(tArmourA, q, dx.yx * s * 4.7, dy.yx * s * 4.7); float g = texture(tArmourB, q).x - 0.5; lean += near1 * 0.45 * d1 * leans(f).yx; gOpen *= mix(1.0, f.w, near1 * 0.8 * d1); tone += near1 * 0.35 * g; }
    float near2 = smoothstep(0.018, 0.005, pix); if (near2 > 0.0) { vec4 f = texture(tArmourA, p * s * 21.0 + 0.11); lean += near2 * 0.35 * leans(f); gOpen *= mix(1.0, f.w, near2 * 0.6); }
    // The finish: rolled one way, uneven, and darker or bluer where the heat has been.
    float cloud = pn3(vShip * 0.06 + lot * 9.0), roll = pn3(vec3(p.x * 0.10, p.y * 1.7, lot * 50.0)) - 0.5, spot = pn3(vShip * 0.45) - 0.5; roll *= smoothstep(1.2, 0.3, pix);
    c *= (0.62 + 0.62 * a1) * (1.0 + 0.55 * d1 * tone) * (0.86 + 0.28 * cloud) * (1.0 + 0.16 * roll); c *= mix(vec3(0.90, 0.97, 1.08), vec3(1.09, 1.0, 0.89), smoothstep(0.15, 0.85, a2));
    gRough = (kind == 2 ? 0.42 : kind == 4 ? 0.72 : kind == 3 ? 0.66 : 0.54) + 0.20 * (a3 - 0.5) + 0.30 * tone * d1 + 0.16 * (cloud - 0.5) + 0.16 * roll + 0.10 * spot; gMetal = kind == 2 ? 0.9 : kind == 4 ? 0.3 : mix(0.35, 0.8, step(0.6, a2));
    if (kind == 5) { float heat = clamp(0.5 + 0.35 * roll + 0.5 * (cloud - 0.5) + 0.03 * vSkin.y, 0.0, 1.0); c *= mix(mix(vec3(0.55, 0.62, 0.95), vec3(0.75, 0.48, 0.62), smoothstep(0.2, 0.5, heat)), vec3(1.15, 0.85, 0.5), smoothstep(0.5, 0.9, heat)); gRough = 0.4; gMetal = 0.9; }
  }
  if (isAcross) lean = lean.yx; lean *= smoothstep(1.6, 0.2, pix);
  gLean = along * lean.x + across * lean.y; c *= mix(1.0, gOpen, 0.8); gRough = clamp(gRough, 0.3, 1.0); return c;
}
