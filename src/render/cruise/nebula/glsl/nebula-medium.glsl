// What fills each kind of cloud. Positions are in the cloud's own frame, where its radius is 1.
// Colours are named by role: hot (near the star), skin (the lit surface), body (the bulk), dust (scattered light).
#include <common>
uniform highp sampler3D uNoise;
uniform vec3 uSeed;
uniform vec3 uStretch; // squeezes the cloud along its axes, so no two share an outline
uniform vec4 uStar; // position and glow radius of the star inside the cloud

struct Medium {
  float sigma;  // extinction per radius
  vec4 glow;    // light per radius: hot, skin, body, dust
  float stride; // how far the next step may go, relative to an even step
};

const mat3 TURN_A = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
const mat3 TURN_B = mat3(0.6, 0.0, 0.8, 0.64, 0.6, -0.48, -0.48, 0.8, 0.36);

vec4 noiseAt(vec3 p, float lod) { return textureLod(uNoise, p, lod); }

// Thin bright lines where a smooth field crosses evenly spaced levels, like the edges in marbled ink.
float marble(float field, float count, float sharp) {
  float x = abs(2.0 * fract(field * count) - 1.0);
  return pow(x, sharp);
}
// A field without its fine octaves. Its level lines are long, calm curves: brush strokes rather than fractal lace.
vec4 calm(vec3 p, float lod) { return noiseAt(p, max(lod, 1.7)); }
float ridge(float n, float sharp) { return pow(saturate1(1.0 - abs(2.0 * n - 1.0)), sharp); }

#if defined(KIND_EMISSION)
// A star has blown a cavity into a cold cloud. Its light eats into the wall, and denser lumps
// survive as fingers that point back at it.
float shapeAt(vec3 p, float lod, out vec4 broad, out float depth, out vec3 warped) {
  vec3 v = p - uStar.xyz;
  float r = length(v);
  vec4 w = noiseAt(p * 0.31 + uSeed, lod);
  warped = p + 0.85 * (w.xyz - 0.5);
  broad = noiseAt(TURN_A * warped * 0.5 + uSeed.yzx, lod);
  vec3 toward = normalize(v + 0.35 * (w.yzx - 0.5) + 1e-4);
  float finger = noiseAt(toward * 0.4 + uSeed.zxy, lod).r;
  float wall = 0.04 + 0.8 * finger * (0.4 + broad.b);
  depth = r - wall;
  float edge = length(p * uStretch) + 1.6 * (broad.g - 0.5) + 0.9 * (w.a - 0.5);
  float hull = 1.0 - smoothstep(0.3, 1.25, edge);
  // The bounding sphere must not show, so the fade towards it bites in at uneven depths.
  hull *= 1.0 - smoothstep(0.66, 1.0, length(p) * (1.0 + 1.6 * max(w.b - 0.44, 0.0)));
  return hull * smoothstep(-0.04, 0.14, depth + 0.16 * (broad.a - 0.5)) * smoothstep(0.3, 0.62, broad.r + 0.24 * hull);
}
float coarse(vec3 p, float lod) {
  vec4 b;
  float d;
  vec3 q;
  return shapeAt(p, lod, b, d, q);
}
Medium mediumAt(vec3 p, float lod, float shade) {
  Medium m = Medium(0.0, vec4(0.0), 1.0);
  vec4 broad;
  float depth;
  vec3 q;
  float body = shapeAt(p, lod, broad, depth, q);
  float r = length(p - uStar.xyz);
  float inside = 1.0 - smoothstep(0.7, 1.0, length(p));
  // The hollow round the star is not empty: threads of gas cross it, with darker air between them.
  float heart = exp(-r * r * 22.0) * inside;
  if (heart > 0.02) {
    vec4 thread = noiseAt(TURN_B * (q + 0.3 * (broad.xyz - 0.5)) * vec3(1.1, 2.3, 1.5) + uSeed.yxz, lod + 1.2);
    float web = ridge(thread.g, 7.0) + 0.7 * ridge(thread.b, 11.0);
    m.glow.x = heart * (0.05 + 1.7 * web * smoothstep(0.3, 0.62, thread.r));
    m.glow.y = heart * 0.9 * web;
  }
  // A faint glow of thin gas reaches well past the cloud itself.
  float aura = 1.0 - smoothstep(0.15, 0.95, length(p));
  m.glow.z = 0.5 * aura * aura * (0.4 + broad.a);
  m.stride = mix(1.5, 0.4, smoothstep(0.0, 0.12, body));
  if (body < 0.004) return m;
  vec4 fine = noiseAt(TURN_B * (q + 0.3 * (broad.xyz - 0.5)) * 1.05 + uSeed.zxy, lod + 0.9);
  // Fibres run along the folds, and tear the gas into strands with crisp ends.
  vec4 grain = noiseAt(TURN_A * (q + 0.16 * (fine.xyz - 0.5)) * vec3(1.5, 4.6, 2.7), lod + 2.2);
  float strand = ridge(grain.g, 5.0) + 0.6 * ridge(grain.r, 8.0);
  vec4 flow = calm(TURN_B * (q + 0.25 * (broad.xyz - 0.5)) * 0.62 + uSeed.zyx, lod);
  float ink = marble(flow.a + 0.07 * fine.b, 5.0, 6.0);
  float eat = 0.72 * (1.0 - fine.r) + 0.3 * (1.0 - min(strand, 1.0)) + 0.2 * (1.0 - ink);
  // Toward the outside the cloud thins to translucent wisps instead of ending in a wall.
  float thin = smoothstep(0.3, 1.0, length(p * uStretch));
  float d = saturate1((body - eat * (1.0 - 0.55 * body)) * mix(3.2, 2.2, thin));
  // A thin veil fills the gaps, so the cloud has soft air around its hard forms.
  float veil = body * (0.015 + 0.07 * fine.b * fine.b);
  if (d + veil <= 0.0) return m;
  float lit = exp(-shade);
  float front = exp(-max(depth, 0.0) * 9.0) * (0.25 + 0.75 * lit);
  float skin = 1.0 - smoothstep(0.1, 0.7, d);
  m.sigma = (22.0 * d * d + 2.0 * d) * mix(1.0, 0.3, thin) + veil;
  float silk = 0.25 + 1.3 * strand;
  float warm = smoothstep(0.42, 0.7, broad.b + 0.5 * front);
  m.glow.x += d * silk * (60.0 * front * front * front * (0.12 + ink) + 5.0 * ink * warm * lit);
  m.glow.y += d * skin * silk * (20.0 * front + 6.0 * lit) * (0.12 + 1.8 * ink) + 0.8 * veil * front;
  m.glow.z += (d * silk * (0.2 + 15.0 * lit * lit) * (0.06 + 1.8 * fine.g * fine.g * fine.g + 0.9 * ink) + 3.0 * veil * (0.3 + lit)) * (1.0 - 0.5 * warm) * (1.0 - 0.7 * front);
  m.glow.w = d * (2.5 + 4.0 * broad.b);
  return m;
}

#elif defined(KIND_REFLECTION)

// Cold dust lit by a young blue star: silky parallel sheets, brightest near the star.
float shapeAt(vec3 p, float lod, out vec4 broad, out vec3 warped) {
  vec4 w = noiseAt(p * 0.3 + uSeed, lod);
  warped = p + 0.7 * (w.xyz - 0.5);
  broad = noiseAt(TURN_B * warped * 0.5 + uSeed.zxy, lod);
  float edge = length(p * uStretch) + 1.7 * (broad.g - 0.5) + 0.8 * (w.a - 0.5);
  float hull = (1.0 - smoothstep(0.15, 1.15, edge)) * (1.0 - smoothstep(0.55, 1.0, length(p)));
  return hull * smoothstep(0.3, 0.72, broad.r + 0.25 * hull);
}
float coarse(vec3 p, float lod) {
  vec4 b;
  vec3 q;
  return 0.6 * shapeAt(p, lod, b, q);
}
Medium mediumAt(vec3 p, float lod, float shade) {
  Medium m = Medium(0.0, vec4(0.0), 1.0);
  vec4 broad;
  vec3 q;
  float body = shapeAt(p, lod, broad, q);
  if (body < 0.004) return m;
  // Draped veils: thin folded sheets of a calm field, brushed along their length with fine fibres.
  vec3 k = TURN_A * (q + 0.3 * (broad.xyz - 0.5));
  vec4 fold = calm(k * 0.72 + uSeed.yzx, lod);
  vec4 fibre = noiseAt((k + 0.25 * (fold.xyz - 0.5)) * vec3(0.6, 2.6, 1.3), lod + 1.7);
  float drape = ridge(fold.r, 12.0) + 0.8 * ridge(fold.g, 15.0);
  // The gas is torn: whole stretches of a sheet are missing, and what is left ends in a crisp edge.
  float torn = smoothstep(0.34, 0.5, fibre.b + 0.5 * broad.a - 0.2 + 0.25 * drape);
  float silk = (0.1 + 3.2 * fibre.r * fibre.r * fibre.r + 1.9 * ridge(fibre.g, 9.0)) * torn;
  float soot = smoothstep(0.52, 0.62, fold.b + 0.2 * (fibre.a - 0.5)) * body;
  float d = body * (0.008 + 1.5 * drape * silk);
  vec3 v = p - uStar.xyz;
  float near = 1.0 / (1.0 + dot(v, v) * 26.0);
  float lit = exp(-0.8 * shade);
  float light = lit * (0.10 + 2.4 * near);
  m.sigma = 5.0 * d + 9.0 * soot;
  m.glow.x = d * 13.0 * near * near * lit;
  m.glow.y = d * 7.0 * light * silk;
  m.glow.z = d * 7.0 * (0.04 + light);
  m.glow.w = d * 4.0 + soot * 5.0;
  return m;
}

#elif defined(KIND_DARK) || defined(KIND_DUST)

// A cold lump of soot. Dark clouds swallow the sky behind them, with light leaking through the rim.
// Dust hazards use the same billows with a packed core that smoulders.
float shapeAt(vec3 p, float lod, out vec4 broad, out vec3 warped) {
  vec4 w = noiseAt(p * 0.36 + uSeed, lod);
  warped = p + 0.5 * (w.xyz - 0.5);
  broad = noiseAt(TURN_A * warped * 0.62 + uSeed.yzx, lod);
  float edge = length(p * uStretch) + RAGGED * (broad.g - 0.5) + 0.4 * RAGGED * (w.a - 0.5);
  float hull = 1.0 - smoothstep(HULL_FROM, HULL_TO, edge);
  hull *= 1.0 - smoothstep(FADE_FROM, 1.0, length(p));
  float core = CORE * (1.0 - smoothstep(0.2, 0.75, length(p)));
  return hull * smoothstep(0.26, 0.6, broad.r + 0.26 * hull + core);
}
float coarse(vec3 p, float lod) {
  vec4 b;
  vec3 q;
  return shapeAt(p, lod, b, q);
}
Medium mediumAt(vec3 p, float lod, float shade) {
  Medium m = Medium(0.0, vec4(0.0), 1.0);
  vec4 broad;
  vec3 q;
  float body = shapeAt(p, lod, broad, q);
  m.stride = mix(1.5, 0.35, smoothstep(0.0, 0.1, body));
  if (body < 0.004) return m;
  vec4 fine = noiseAt(TURN_B * (q + 0.2 * (broad.xyz - 0.5)) * 1.5 + uSeed.zxy, lod + 1.5);
  vec4 grain = noiseAt(TURN_A * (q + 0.1 * (fine.xyz - 0.5)) * 3.9, lod + 2.6);
  vec4 flow = calm(TURN_B * (q + 0.2 * (broad.xyz - 0.5)) * 0.7 + uSeed.zyx, lod);
  float ink = marble(flow.a + 0.06 * fine.b, 5.0, 6.0);
  float eat = 0.6 * (1.0 - fine.r) + 0.13 * (1.0 - grain.g) + 0.12 * (1.0 - ink);
  float d = saturate1((body - eat * (1.0 - 0.65 * body)) * 2.0);
  if (d <= 0.0) return m;
  float lit = exp(-shade);
  float rim = (1.0 - smoothstep(0.05, 0.5, d)) * smoothstep(0.0, 0.05, d);
  // Scenery wears thin at the edge. A hazard stays solid out to the radius that counts.
  float solid = 1.0 - THINNING * smoothstep(0.3, 1.0, length(p * uStretch));
  m.sigma = SIGMA * d * (0.35 + d) * solid;
#ifdef KIND_DUST
  float vein = ridge(noiseAt(TURN_B * q * 0.95 + uSeed, lod + 0.9).b, 9.0);
  float deep = 1.0 - smoothstep(0.1, 0.85, length(p));
  // Embers show in the folds, and through the thinner places over the hot core.
  float ember = vein * (0.3 + deep) + 0.5 * deep * (1.0 - smoothstep(0.1, 0.6, d));
  m.glow.x = d * 90.0 * ember * ember;
  m.glow.y = d * lit * (3.0 * ink + 4.0 * rim);
  m.glow.z = d * 6.5 * (0.1 + lit) * (0.15 + 1.2 * fine.g * fine.g + 0.6 * ink);
  m.glow.w = d * 8.0;
#else
  float backlit = smoothstep(0.35, 0.95, lit);
  m.glow.x = d * backlit * (13.0 * rim + 5.0 * ink * ink);
  m.glow.y = d * backlit * 7.0 * ink * (1.0 - rim);
  m.glow.z = d * 15.0 * (0.12 + lit) * (0.1 + 1.6 * fine.g * fine.g * fine.g + 0.6 * ink);
  m.glow.w = d * 12.0;
#endif
  return m;
}

#elif defined(KIND_REMNANT)
// The shell of an old explosion: crumpled sheets of gas, seen as threads where they fold.
// The threads are drawn on the shell itself, so few steps are enough to keep them thin.
float coarse(vec3 p, float lod) { return 0.0; }
Medium mediumAt(vec3 p, float lod, float shade) {
  Medium m = Medium(0.0, vec4(0.0), 1.0);
  float r = length(p * uStretch);
  vec3 dir = p / max(length(p), 1e-3);
  vec4 w = noiseAt(dir * 0.3 + uSeed, lod);
  vec4 dents = noiseAt(TURN_A * dir * 0.55 + uSeed.yzx, lod);
  float outer = r + 0.34 * (w.a - 0.5) + 0.16 * (dents.g - 0.5);
  float off = outer - 0.7;
  // Short steps through the shell, long ones across the hollow.
  m.stride = clamp(abs(off) * 12.0, 0.32, 2.5);
  float rim = 1.0 - smoothstep(0.85, 1.0, length(p));
  m.glow.z = 0.06 * (1.0 - smoothstep(0.3, 0.75, outer));
  float shell = exp(-off * off * 1300.0) * rim;
  if (shell < 0.004) return m;
  vec3 q = p + 0.5 * (w.xyz - 0.5);
  vec4 a = calm(TURN_B * q * 0.62 + uSeed.zxy, lod);
  vec4 b = calm(TURN_A * (q + 0.35 * (a.xyz - 0.5)) * 1.15, lod);
  vec4 c = noiseAt(TURN_B * (q + 0.16 * (b.xyz - 0.5)) * 2.1, lod + 1.2);
  float hue = smoothstep(0.4, 0.6, dents.b + 0.3 * (a.a - 0.5));
  float red = ridge(a.r + 0.05 * (c.r - 0.5), 30.0) + 0.8 * ridge(b.g + 0.1 * (c.g - 0.5), 22.0);
  float blue = ridge(a.g + 0.05 * (c.b - 0.5), 30.0) + 0.8 * ridge(b.r + 0.1 * (c.g - 0.5), 22.0);
  // Whole arcs of an old shell have faded away, so its outline is broken.
  float patchy = (0.02 + smoothstep(0.38, 0.62, dents.r)) * smoothstep(0.36, 0.6, 0.65 * w.g + 0.35 * dents.a);
  float knots = 0.35 + 2.2 * c.a * c.a * c.a;
  float both = red + blue;
  m.sigma = shell * patchy * (0.5 + 3.0 * both);
  m.glow.x = shell * patchy * knots * 34.0 * (red * hue + 0.25 * blue * hue);
  m.glow.y = shell * patchy * knots * 34.0 * (blue + 0.25 * red) * (1.0 - hue);
  m.glow.z = shell * (0.1 + patchy * (4.0 * b.a * b.a * b.a + 7.0 * both));
  return m;
}

#elif defined(KIND_PLANETARY)

// The last breath of a small star: a bright inner bubble inside a fainter, combed outer one.
float coarse(vec3 p, float lod) { return 0.0; }
Medium mediumAt(vec3 p, float lod, float shade) {
  Medium m = Medium(0.0, vec4(0.0), 1.0);
  // Pinched at the waist and open at the poles.
  vec3 e = p * vec3(1.16, 0.86, 1.16);
  float r = length(e);
  if (r > 1.0) return m;
  vec3 dir = e / max(r, 1e-3);
  float waist = 1.0 - dir.y * dir.y;
  vec4 w = noiseAt(p * 0.5 + uSeed, lod);
  vec4 ray = noiseAt(dir * 0.62 + uSeed.yzx + 0.1 * r, lod);
  vec4 fine = noiseAt(TURN_B * (p + 0.2 * (w.xyz - 0.5)) * 1.7 + uSeed.zxy, lod + 1.6);
  float inner = 0.4 + 0.1 * (ray.r - 0.5) + 0.07 * (w.g - 0.5);
  float outer = 0.72 + 0.16 * (ray.g - 0.5) + 0.12 * (w.r - 0.5);
  m.stride = clamp(min(abs(r - inner) * 14.0, abs(r - outer) * 9.0 + 0.3), 0.32, 2.0);
  float ring = exp(-pow((r - inner) / 0.034, 2.0));
  float skirt = exp(-pow((r - inner - 0.05) / 0.05, 2.0));
  float shell = exp(-pow((r - outer) / 0.032, 2.0));
  vec4 flow = calm(TURN_A * (p + 0.3 * (w.xyz - 0.5)) * 1.0 + uSeed.zyx, lod);
  float ink = marble(flow.a, 4.0, 5.0);
  float comb = ridge(calm(dir * 0.8 + uSeed + 0.08 * r, lod).b, 5.0);
  float between = smoothstep(inner, inner + 0.05, r) * (1.0 - smoothstep(outer - 0.1, outer + 0.03, r));
  float fade = 1.0 - smoothstep(0.88, 1.0, r);
  float hollow = 1.0 - smoothstep(inner - 0.1, inner, r);
  float knots = 0.2 + 1.8 * fine.g * fine.g;
  float belt = 0.02 + waist * waist * waist * waist;
  m.sigma = fade * (3.0 * ring * belt + 1.2 * shell * (0.3 + comb) + 0.05 * between);
  m.glow.x = fade * (0.02 * hollow + 13.0 * ring * belt * (0.1 + ink) * knots);
  m.glow.y = fade * (14.0 * skirt * belt * belt * (0.1 + ink) * knots + 0.3 * between * comb * fine.b);
  m.glow.z = fade * (shell * (0.3 + 5.0 * comb * knots + 3.0 * ink) + 0.05 * between * (0.1 + comb) + 0.01 * hollow);
  return m;
}

#endif
