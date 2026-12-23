precision highp float;
precision highp int;

// Pass 1, low resolution: the smooth fields that lay out the picture.
uniform vec2 uExtent;
uniform vec4 uOffsets[2];
uniform vec4 uSpine;     // direction.xy, offset, bend
uniform vec3 uKnots[3];  // position.xy, radius
uniform vec4 uBank;      // direction.xy, distance, amount
uniform vec4 uGalaxy;
uniform float uFeatures[5];
uniform float uNebula;
uniform float uHeat;

in vec2 vUv;
layout(location = 0) out vec4 outWarp;
layout(location = 1) out vec4 outMask;

#include <backdropNoise>
#include <backdropPlace>

/** Dust of the galaxy's band: one great rift that swells, thins and breaks, with branches off it. */
float riftMask(vec2 p, vec2 w1, vec2 w2) {
  float d = acrossBand(p + 0.25 * w1 + 0.11 * w2);
  float swell = smoothstep(-0.70, 0.55, fbm(p * 1.7 + uOffsets[0].zy, 3));
  float lane = exp(-d * d / (0.0015 + 0.017 * swell * swell)) * smoothstep(0.02, 0.35, swell);
  // Gaps where the stars show through, so it is a row of clouds and not a river on a map.
  lane *= mix(0.42, 1.0, smoothstep(-0.25, 0.12, fbm(p * 2.7 + 0.8 * w2 + uOffsets[1].wy, 4)));
  // A thinner lane runs beside it for part of the way.
  float side = d + 0.13 + 0.10 * w1.x;
  float second = exp(-side * side / 0.0011) * smoothstep(0.05, 0.40, fbm(p * 1.9 + uOffsets[1].zw, 3));
  float net = 1.0 - abs(fbm(p * 3.4 + 1.3 * w1 + uOffsets[1].yx, 4));
  float branches = smoothstep(0.76, 0.97, net) * exp(-d * d / 0.030);
  return max(max(lane, 0.85 * second), 0.8 * branches);
}

/** A dark mass that grows in from outside the frame and ends in a ragged head, with loose crumbs. */
float darkMass(vec2 p, vec2 w1, vec2 w2) {
  vec2 q = p + 0.20 * w1 + 0.13 * w2 - uSubject.xy;
  vec2 root = vec2(cos(uSubject.w), sin(uSubject.w));
  float along = dot(q, root);
  float across = dot(q, vec2(-root.y, root.x));
  // Each cloud leans its own way, has its own neck, and one side heavier than the other.
  float lean = uSubject2.y - 0.5;
  across += lean * 1.6 * along * along / (0.3 + abs(along));
  float t = max(along, 0.0);
  bool floating = uSubject2.x < 0.5;
  float girth = uSubject.z * (1.0 - (0.22 + 0.35 * abs(lean)) * exp(-pow((t - 1.9 * uSubject.z) / (0.8 * uSubject.z), 2.0)));
  float past = min(along, 0.0);
  if (floating) {
    // A free globule: a long body that thins to a frayed tail.
    float body = 3.2 * uSubject.z;
    past += max(along - body, 0.0);
    girth *= 1.0 - 0.5 * smoothstep(0.0, body, t);
  } else {
    girth += 0.75 * t * t * (1.0 + 1.4 * lean * sign(across));
  }
  float d = (length(vec2(past, across)) - girth) / uSubject.z;
  float mass = smoothstep(0.55, -0.35, d);
  float crumbs = smoothstep(0.30, 0.62, fbm(p * 4.6 + w1 + uOffsets[1].zx, 4)) * smoothstep(2.6, 0.4, d);
  return max(mass, 0.72 * crumbs);
}

/** Dust threads silhouetted against the bulge: thick near the galaxy's plane, frayed elsewhere. */
float bulgeDust(vec2 p, vec2 w1, vec2 w2) {
  vec2 g = toSubject(p + 0.16 * w1 + 0.08 * w2);
  float lane = exp(-pow((g.y + 0.22) / 0.13, 2.0)) * smoothstep(-0.55, 0.25, fbm(p * 2.3 + uOffsets[0].zy, 3));
  float reach = smoothstep(1.6, 0.4, length(g));
  // A few great lanes, and small threads only here and there.
  float fray = 0.10 * fbm(p * 9.0 + 2.0 * w2, 4);
  float great = smoothstep(0.86, 1.0, 1.0 - abs(fbm(p * 1.5 + 0.9 * w1 + 0.35 * w2 + uOffsets[1].yx, 5)) + fray);
  great *= smoothstep(-0.30, 0.15, fbm(p * 2.1 + uOffsets[0].wx, 3));
  float some = smoothstep(0.05, 0.40, fbm(p * 1.8 + uOffsets[1].wz, 3));
  float small = smoothstep(0.84, 0.98, 1.0 - abs(fbm(p * 4.3 + 1.5 * w1 + uOffsets[0].yx, 4))) * some;
  return reach * max(max(lane, great), 0.75 * small);
}

void main() {
  vec2 p = (vUv - 0.5) * uExtent;
  vec2 w1 = vec2(fbm(p * 1.25 + uOffsets[0].xy, 4), fbm(p * 1.25 + uOffsets[0].zw, 4));
  vec2 w2 = vec2(fbm(p * 2.6 + 1.5 * w1 + uOffsets[1].xy, 5), fbm(p * 2.6 + 1.5 * w1 + uOffsets[1].zw, 5));
  outWarp = vec4(w1, w2);

  // A bent river of cloud crosses the frame; open sky is left on both sides of it.
  vec2 q = p + 0.30 * w1;
  float along = dot(q, uSpine.xy);
  float across = dot(q, vec2(-uSpine.y, uSpine.x)) - uSpine.z - uSpine.w * (along * along - 0.25);
  float width = mix(0.13, 0.46, uNebula) * (1.0 + 0.6 * w2.x);
  float river = exp(-across * across / (width * width));
  float patches = smoothstep(-0.15, 0.6, fbm(p * 1.1 + uOffsets[1].wx + 0.6 * w1, 4) + 0.35 * uNebula);
  if (uPlace == PLANE) river = riftMask(p, w1, w2);
  if (uPlace == DARK_CLOUD) river = darkMass(p, w1, w2);
  if (uPlace == BULGE) river = bulgeDust(p, w1, w2);
  float mask = max(river * uCloud.x, 0.75 * patches * uNebula * uCloud.y);
  if (uPlace == HALO || uPlace == CLUSTER) {
    // Keep cloud off the subject.
    vec2 away = (p - uSubject.xy) / (uSubject.z * (uPlace == HALO ? 1.1 : 5.0));
    mask -= 0.9 * exp(-dot(away, away));
  }

  // Keep the sky open around the distant galaxy.
  vec2 g = (p - uGalaxy.xy) / (1.25 * uGalaxy.z);
  mask -= uFeatures[2] * 0.75 * exp(-dot(g, g));

  float heat = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 d = (q - uKnots[i].xy) / uKnots[i].z;
    heat += exp(-dot(d, d));
  }
  float hue = 0.92 * smoothstep(-0.12, 0.55, 0.9 * w1.y + 0.5 * across + 0.35 * w2.y);
  float bank = dot(p + 0.22 * w1 + 0.06 * w2, uBank.xy) - uBank.z;
  outMask = vec4(mask, hue, min(heat, 1.2) * uHeat, bank);
}
