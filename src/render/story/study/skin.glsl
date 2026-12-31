// The paint of the new hulls. A corner's colour is already that of what it is made of: see weld.ts.
// A plate says by itself what it is made of and how one measures along and across it (vSkin:
// along, across, its lot, its kind), so that no seam ever runs against its shape. Large plates stay whole. Small things
// are few, stand in groups, and have the size of people: hatches of a metre or two, louvres, labels.
varying vec4 vSkin; uniform float uScale; uniform highp sampler2D tMarks; uniform vec4 uMarkAt[4]; uniform vec4 uMarkUp[4]; uniform float uBolder; uniform vec4 uSheen; uniform float uFiner; uniform vec2 uRows;
float gRough, gMetal; vec2 gBent;
// How dark a thin line is: `far` from its middle, `wide` to each side, never thinner than the picture can hold.
float thin(float far, float wide, float pix) { return (1.0 - smoothstep(wide, wide + pix, far)) * min(1.0, 2.0 * wide / pix); }
float boxAt(vec2 p, vec2 r, float cut) { vec2 q = abs(p) - r + cut; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - cut; }
// Gives the colour; leaves the shine in gRough and gMetal and the lean of the face in gBent.
vec3 skinned(vec3 tint, vec3 ship, vec3 face, float pix1) {
  float pix = pix1 / uScale, lot = vSkin.z; int kind = int(vSkin.w + 0.5); vec2 at = vSkin.xy / uScale; float id = floor(lot * 4096.0);
  bool isPlate = kind == 1 || kind == 2 || kind == 3; vec3 c = tint;
  float soft = pn3(ship * 0.9 / uScale) * 0.6 + pn3(ship * 2.7 / uScale + 5.0) * 0.4;
  gBent = vec2(0.0);
  gRough = kind == 1 ? uSheen.x : kind == 2 ? 0.34 : kind == 3 ? uSheen.y : kind == 4 ? 0.92 : kind == 5 ? 0.26 : 0.50;
  gMetal = kind == 1 ? uSheen.z : kind == 2 ? 0.85 : kind == 3 ? uSheen.w : kind == 4 ? 0.1 : kind == 5 ? 0.85 : 0.65;
  gRough += 0.12 * (soft - 0.5);
  if (isPlate) {
    // Half of the plates are one piece. The others are made of a few, and one in eight of many.
    float how = ph(vec2(id, 1.7));
    if (uRows.x > 0.0 && kind != 2) {
      // Long smooth sheets, each row shifted against the next. Their joints are hairlines, and the sheets hardly differ.
      vec2 g = vSkin.xy / uRows; g.x += 0.37 * floor(g.y) + id * 0.13; vec2 n = floor(g), f = fract(g), e = (0.5 - abs(f - 0.5)) * uRows; float near1 = min(e.x, e.y), name = ph(n + id * 0.13), name2 = ph(n * 1.7 + 9.0);
      float seam = thin(near1, 0.15, pix1); c *= 1.0 - 0.6 * seam; c *= 0.94 + 0.12 * name; gRough += 0.12 * (name2 - 0.5) + 0.1 * seam;
      vec2 way = e.x < e.y ? vec2(sign(f.x - 0.5), 0.0) : vec2(0.0, sign(f.y - 0.5));
      gBent += way * smoothstep(0.35, 0.08, near1) * 0.2 * smoothstep(0.6, 0.2, pix1) + (vec2(name, name2) - 0.5) * 0.016;
      // Detail stands in few places: a strip in one sheet of four, with service covers in it. All else stays plain.
      if (name2 > 0.72) {
        vec2 p = vec2((f.x - 0.5) * uRows.x, (f.y - 0.36) * uRows.y), r = vec2(17.0 + 9.0 * name, 3.6); float d = max(abs(p.x) - r.x, abs(p.y) - r.y);
        if (d < 0.3) {
          vec4 cover = plates(p / 7.0 + id, vec2(2.4, 0.9)); float e2 = length(cover.xy) * 7.0, own1 = ph(vec2(cover.z, 5.0)), in1 = step(d, 0.0);
          c *= 1.0 - 0.55 * thin(abs(d), 0.1, pix1); c *= 1.0 - in1 * (0.3 * thin(e2, 0.07, pix1) + 0.10 * (own1 - 0.3)); gRough += in1 * 0.14 * (own1 - 0.4);
        }
      }
      // From close by the sheets show faint welds, so that one sees how large they are.
      float weld1 = abs(fract(vSkin.x / 11.0) - 0.5) * 11.0, close1 = smoothstep(0.35, 0.1, pix1); c *= 1.0 - 0.22 * close1 * thin(weld1, 0.03, pix1);
    } else if (how > 0.30) {
      vec4 sub = plates(at + how * 31.0, how > 0.88 ? vec2(0.62, 0.30) : vec2(2.6, 0.72)); float e = length(sub.xy), name = ph(vec2(sub.z, id));
      float seam = thin(e, 0.006 / uFiner, pix); c *= 1.0 - min(0.9, 0.74 * uBolder) * seam; c *= 0.995 + 0.13 * uBolder * (name - 0.5); gRough += 0.10 * uBolder * (name - 0.5);
      gBent += normalize(sub.xy + 1e-6) * smoothstep(0.022, 0.004, e) * 0.35 * uBolder * smoothstep(0.03 * uBolder, 0.012, pix) + (vec2(name, ph(vec2(name * 91.0, 3.0))) - 0.5) * 0.018 * uBolder;
    }
    if (uFiner > 1.0 && uRows.x <= 0.0) {
      // Between those lie many finer sheets, each with a sheen of its own. Their joints are a finger wide.
      vec4 leaf = plates(at + how * 17.0 + 4.0, vec2(0.86, 0.21)); float e2 = length(leaf.xy), name2 = ph(vec2(leaf.z, id + 5.0)), some = ph(vec2(id, 6.1)) < 0.78 ? 1.0 : 0.35;
      c *= 1.0 - 0.55 * some * thin(e2, 0.0017, pix); c *= 1.0 + 0.055 * some * (name2 - 0.5); gRough += 0.10 * some * (name2 - 0.5);
      gBent += (vec2(name2, ph(vec2(name2 * 57.0, 8.0))) - 0.5) * 0.026 * some;
      // Rows of fasteners and small covers along some of them, only from close by.
      float bolt = length(vec2(fract(at.x / 0.021) - 0.5, (e2 - 0.007) / 0.021)); c *= 1.0 - 0.45 * some * smoothstep(0.004, 0.0015, pix) * step(0.5, name2) * smoothstep(0.17, 0.10, bolt);
    }
    // No large sheet is quite flat: it only shows in what it mirrors.
    gBent += (vec2(pn3(vec3(at * 1.6, lot * 40.0)), pn3(vec3(at * 1.6 + 9.0, lot * 40.0))) - 0.5) * (kind == 2 ? 0.05 : 0.022);
    if (pix < 0.03) {
      float near1 = smoothstep(0.03, 0.012, pix);
      // Hatches: a door for people, a line round it, a grip, and a label beside it.
      vec2 cell = vec2(1.15, 0.52) / uFiner, g = at / cell; vec2 n = floor(g); float dice = ph(n + id * 0.37);
      if (dice < 0.20) {
        vec2 size = (dice < 0.12 ? vec2(0.045, 0.085) : vec2(0.11, 0.055)) / uFiner, p = (fract(g) - 0.5) * cell - (vec2(ph(n + 3.1), ph(n + 7.7)) - 0.5) * vec2(0.6, 0.14) / uFiner; float d = boxAt(p, size, 0.014);
        c *= 1.0 - near1 * (0.75 * thin(abs(d), 0.0035, pix) + 0.35 * thin(abs(d + 0.012), 0.0018, pix)); c *= 1.0 - 0.10 * near1 * step(d, 0.0) * step(0.5, fract(dice * 77.0));
        gRough = mix(gRough, gRough + 0.14, near1 * step(d, 0.0));
        vec2 grip = p - vec2(size.x * 0.55, 0.0); c *= 1.0 - 0.7 * near1 * thin(boxAt(grip, vec2(0.004, 0.014), 0.002), 0.001, pix);
        vec2 word = p - vec2(size.x + 0.05, 0.02), letter = floor(word / vec2(0.008, 0.018)); float isWord = step(boxAt(word, vec2(0.028, 0.017), 0.0), 0.0) * step(0.42, ph(letter + dice)) * step(0.3, fract(word.y / 0.018));
        c = mix(c, kind == 3 ? vec3(0.5) : vec3(0.06), 0.65 * near1 * isWord * smoothstep(0.02, 0.008, pix));
      } else if (dice > 0.955) {
        // Louvres that let heat out.
        vec2 p = (fract(g) - 0.5) * cell; float d = boxAt(p, vec2(0.21, 0.075) / uFiner, 0.01), slat = fract(p.x * uFiner / 0.03);
        float in1 = smoothstep(0.004, -0.004, d) * near1; c *= 1.0 - in1 * mix(0.45, 0.85 * smoothstep(0.35, 0.5, slat) * smoothstep(1.0, 0.85, slat), smoothstep(0.012, 0.005, pix)); c *= 1.0 - 0.6 * near1 * thin(abs(d), 0.003, pix); gBent.x += in1 * 0.25 * (slat - 0.5) * smoothstep(0.012, 0.005, pix);
      }
    }
    if (kind == 1) {
      // Shielding is laid in small tiles. They only show from close by.
      vec2 t = at / vec2(0.145, 0.145); t.x += 0.5 * mod(floor(t.y), 2.0); vec2 e = (0.5 - abs(fract(t) - 0.5)) * 0.145; float tile = ph(floor(t) + 0.5), near2 = smoothstep(0.012, 0.004, pix);
      c *= 1.0 - near2 * (0.20 * thin(min(e.x, e.y), 0.0015, pix) + 0.05 * (tile - 0.5)); gRough += near2 * 0.10 * (tile - 0.5);
    } else if (kind == 2) {
      float brush = pn3(vec3(at.x * 2.5, at.y * 70.0, 4.0)) * smoothstep(0.012, 0.004, pix) + 0.5 * (1.0 - smoothstep(0.012, 0.004, pix));
      gRough += 0.14 * (brush - 0.5); c *= 0.94 + 0.12 * brush;
    }
  } else if (kind == 0) {
    // Works: each piece its own, with panels, pipes and gaps that have no order.
    vec4 sub = plates(at * (uRows.x > 0.0 ? 0.35 : 1.0) + lot * 17.0, vec2(0.34, 0.16)); float e = length(sub.xy), name = ph(vec2(sub.z, 3.0));
    float seen = smoothstep(0.05, 0.015, pix); c *= mix(1.0, 0.55 + 0.9 * name, 0.8 * seen); c *= 1.0 - 0.7 * thin(e, 0.006, pix); gRough = 0.32 + 0.42 * mix(0.5, name, seen); gMetal = name > 0.7 ? 0.15 : 0.8;
    gBent += normalize(sub.xy + 1e-6) * smoothstep(0.03, 0.006, e) * 0.6 * seen;
  } else if (kind == 5) {
    // `across` runs from where it is cold to where it is hot.
    float hot = clamp(vSkin.y, 0.0, 1.0) + 0.16 * (soft - 0.5); vec3 straw = vec3(0.62, 0.44, 0.24), violet = vec3(0.30, 0.18, 0.33), blue = vec3(0.13, 0.22, 0.42);
    c = mix(mix(mix(tint, straw, smoothstep(0.10, 0.45, hot)), violet, smoothstep(0.42, 0.68, hot)), blue, smoothstep(0.66, 0.95, hot));
  }
  // Names and numbers, in paint.
  for (int i = 0; i < 4; i++) {
    if (uMarkUp[i].w <= 0.0) continue; vec3 q = ship - uMarkAt[i].xyz; if (dot(q, q) > 9.0) continue;
    vec3 up = uMarkUp[i].xyz, on = vec3(0.0, 0.0, sign(uMarkAt[i].w)), out1 = cross(on, up); vec2 p = vec2(dot(q, on), dot(q, up)) / uMarkUp[i].w;
    float row = abs(uMarkAt[i].w) - 1.0; if (dot(normalize(face), out1) < 0.6 || abs(p.x) > 2.5 || abs(p.y) > 0.5) continue;
    float d = (texture(tMarks, vec2(p.x / 5.0 + 0.5, (row + 0.5 - p.y) / 2.0)).r - 0.5) * 0.5, w = pix1 / uMarkUp[i].w;
    float ink = smoothstep(-w, w, d) * 0.97;
    c = mix(c, vec3(0.014, 0.018, 0.026), ink); gRough = mix(gRough, 0.9, ink); gMetal *= 1.0 - ink;
  }
  gRough = clamp(gRough, 0.14, 1.0); return c;
}
