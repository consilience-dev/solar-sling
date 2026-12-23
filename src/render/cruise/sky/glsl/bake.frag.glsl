// The sky at rest as physical quantities, for one face of the cube maps.
// outLight: old starlight and its temperature, young starlight and its temperature (10,000 K).
// outGas: hydrogen, oxygen, how much dust hides the far stars, starlight scattered by dust.
#include <common>
#include <noise>
uniform vec3 uShip;       // thousands of light-years from the galactic centre
uniform vec3 uSeed;
uniform float uArmTurn;
uniform vec2 uGain;       // brings the light of this place into display range, and the level below which it sinks
uniform vec2 uClouds;     // strength of the painted hydrogen and oxygen clouds
uniform vec4 uPieceAt[PIECES];   // direction, angular radius
uniform vec4 uPieceLook[PIECES]; // kind, seed, tilt, strength
uniform vec3 uMood;       // factors on the painted clouds, the glow of the galaxy, and its dust lanes
uniform vec2 uCentre;     // width and height of the galaxy's glow in this sky, 1 = as the model has it
uniform vec4 uHeroAt;     // the subject of this place: direction, angular radius
uniform vec4 uHeroLook;   // its number, noise offset, tilt, flattening
uniform vec2 uHeroStars;  // temperature of its stars in 10,000 K, a random number
in vec3 vRay;
layout(location = 0) out vec4 outLight;
layout(location = 1) out vec4 outGas;

#include <galaxy>


// One series of stops is spaced for the clouds around the ship, the other crowds around the point
// nearest to the galactic centre. The march takes them in order.
struct Sum { float old; float oldHeat; float young; float youngHeat; float gas; float tau; float haze; };

void march(vec3 d, out Sum s) {
  s = Sum(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  float closest = -dot(uShip, d);
  float miss = max(length(uShip + d * closest), MISS_MIN);
  float a0 = asinh(-closest / miss);
  float a1 = asinh((MARCH_FAR - closest) / miss);
  float nearSize = MARCH_NEAR * (length(uShip) + CLOUD_CORE);
  float nearSpan = log(1.0 + MARCH_FAR / nearSize);
  float i = 1.0;
  float j = 1.0;
  float t = 0.0;
  for (int n = 0; n < 2 * HALF_STEPS - 1; n++) {
    float ti = nearSize * (exp(i / float(HALF_STEPS) * nearSpan) - 1.0);
    float tj = closest + miss * sinh(mix(a0, a1, j / float(HALF_STEPS)));
    float next;
    if (ti < tj) { next = ti; i += 1.0; } else { next = tj; j += 1.0; }
    float dt = max(next - t, 0.0);
    Galaxy g = galaxyAt(uShip + d * (t + 0.5 * dt));
    float block = g.dust * dt;
    // The nearest stars are drawn as points, so only light from farther away counts as glow.
    float far = (t + 0.5 * dt) / (t + 0.5 * dt + RESOLVED * nearSize / MARCH_NEAR);
    float seen = exp(-s.tau - 0.5 * block) * dt * far * far;
    // Dust takes blue light first, which looks like a lower temperature.
    float cooled = 1.0 - REDDEN * (1.0 - exp(-s.tau));
    s.old += g.old * seen;
    s.oldHeat += g.old * seen * g.oldK * 1e-4 * cooled;
    s.young += g.young * seen;
    s.youngHeat += g.young * seen * YOUNG_K * 1e-4 * cooled;
    s.gas += g.gas * seen;
    s.haze += exp(-s.tau) * (1.0 - exp(-block)) * (g.old + 2.0 * g.young);
    s.tau += block;
    t = next;
  }
}

// Tangent-plane coordinates of d around a set piece, in units of its radius. z is 0 behind it.
vec3 pieceSpace(vec3 d, vec4 at, float tilt) {
  float c = dot(d, at.xyz);
  if (c < 0.6) return vec3(9.0, 9.0, 0.0);
  vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), at.xyz));
  vec3 e2 = cross(at.xyz, e1);
  return vec3(rotate2(tilt) * vec2(dot(d, e1), dot(d, e2)) / (c * at.w), 1.0);
}

void addPiece(vec3 d, vec4 at, vec4 look, inout vec4 light, inout vec4 gas) {
  vec3 q = pieceSpace(d, at, look.z);
  if (q.z == 0.0 || dot(q.xy, q.xy) > 4.0) return;
  float r = length(q.xy);
  if (look.x < 1.5) {
    // Globular cluster: a ball of old stars, grainy at the edge.
    float grain = voronoi(q.xy * 9.0 + look.y).x;
    float ball = 1.0 / (1.0 + 60.0 * r * r) + 0.5 * exp(-5.0 * r) * (1.0 - smoothstep(0.0, 0.35, grain));
    light.xy += look.w * ball * (1.0 - smoothstep(0.5, 1.0, r)) * vec2(1.0, CLUSTER_K);
  } else if (look.x < 2.5) {
    // Star-forming cloud: a bright hollow with ragged walls.
    vec2 w = domainWarp(q.xy * 1.4 + look.y, 0.9, 4);
    float wall = ridgedFbm(w, 5);
    float shape = 1.0 - smoothstep(0.25, 1.0, r + 0.7 * (fbm(w * 0.8 + 5.0, 4) - 0.5));
    gas.x += look.w * shape * (0.25 + 2.2 * wall * wall);
    gas.y += look.w * shape * exp(-6.0 * r * r) * (0.5 + wall);
    light.zw += look.w * 0.5 * exp(-14.0 * r * r) * vec2(1.0, 1.4);
  } else {
    // Another spiral galaxy, tilted.
    vec2 g = vec2(q.x, q.y / SPIRAL_TILT);
    float R = length(g) + 1e-3;
    float ragged = fbm(g * 5.0 + look.y, 4);
    float arm = pow(0.5 + 0.5 * cos(2.0 * atan(g.y, g.x) + 4.2 * log(R + 0.05) + 1.6 * (ragged - 0.5)), 2.2);
    // It fades out raggedly, so that it never reads as a ringed planet.
    float edge = 1.0 - smoothstep(0.45, 1.0, R + 0.4 * (ragged - 0.5));
    float lane = 1.0 - 0.6 * smoothstep(0.5, 0.75, ragged) * smoothstep(0.1, 0.3, R);
    light.xy += look.w * lane * (4.5 * exp(-12.0 * length(vec2(q.x, q.y / 0.75))) + 0.22 * exp(-4.5 * R) * edge) * vec2(1.0, 0.46);
    light.zw += look.w * lane * 2.6 * arm * smoothstep(0.08, 0.25, R) * exp(-1.9 * R) * edge * vec2(1.0, 1.1);
    gas.x += look.w * 1.1 * arm * smoothstep(0.52, 0.7, ragged) * exp(-2.2 * R) * edge;
  }
}

#include <skyhero>

void main() {
  vec3 d = normalize(vRay);
  // Brush texture: bend the line of sight a little, in streaks along the band.
  vec3 stroke = vec3(d.x, d.y * 2.6, d.z) * STROKE_SCALE + uSeed.zxy;
  vec3 bend = vec3(snoise(stroke), snoise(stroke + 31.7), snoise(stroke + 67.1)) +
              0.5 * vec3(snoise(stroke * 2.3 + 11.0), snoise(stroke * 2.3 + 43.0), snoise(stroke * 2.3 + 83.0));
  Sum s;
  march(normalize(d / vec3(uCentre, 1.0) + STROKE * bend), s);

  // A painter's contrast: the darkest parts of the glow sink a little, the bright ones stay.
  float level = uGain.x * (s.old + s.young);
  float gain = uGain.x * pow(level / (level + uGain.y), CONTRAST);
  vec4 light = uMood.y * gain * vec4(s.old, s.oldHeat, s.young, s.youngHeat);
  vec4 gas = vec4(uMood.y * uGain.x * s.gas, 0.0, GALAXY_HIDE * s.tau, uMood.y * gain * s.haze);

  // Brushed dust lanes along the band, in front of the glow.
  vec3 along = vec3(d.x, d.y * LANE_STRETCH, d.z) * LANE_SCALE + 0.35 * bend + uSeed.yxz;
  float lanes = smoothstep(0.42, 0.78, ridgedFbm(along, 5)) * smoothstep(0.35, 0.6, fbm(along * 0.45 + 13.0, 3));
  float dim = 1.0 - min(LANES * uMood.z, 0.97) * lanes * exp(-d.y * d.y * LANE_LATITUDE);
  light *= dim * vec4(1.0, mix(0.8, 1.0, dim), 1.0, mix(0.8, 1.0, dim));

  // Clouds near the ship, painted straight onto the sky. They flow along the galactic plane.
  vec3 p = domainWarp(vec3(d.x, d.y * 1.5, d.z) * CLOUD_SCALE + uSeed, 0.9, 4);
  float body = fbm(p * 1.1, 5);
  float ribbon = ridgedFbm(p * 1.6 + 7.0, 5);
  float hollow = fbm(p * 0.8 + 21.0, 3);
  float lat = d.y + 0.3 * (fbm(d * 1.1 + uSeed.yzx, 3) - 0.5);
  float cover = exp(-lat * lat * CLOUD_LATITUDE);
  float cloud = smoothstep(0.42, 0.8, body) * cover;
  float vein = ribbon * ribbon * ribbon;
  float hot = smoothstep(0.44, 0.6, hollow);
  // Lit from inside: a few parts blaze, most stay dim.
  float lit = 0.25 + 2.2 * smoothstep(0.45, 0.8, fbm(p * 0.7 + 57.0, 3));
  // Thin gas is everywhere. It is what the rainbow ring of a fast flight is made of.
  gas.x += THIN_GAS * mix(0.12, 1.0, uMood.x) * (0.2 + 1.6 * smoothstep(0.32, 0.72, body));
  cloud *= uMood.x;
  gas.x += uClouds.x * cloud * lit * (0.1 + 3.2 * vein) * (1.0 - 0.9 * hot);
  gas.y += uClouds.y * cloud * lit * (0.1 + 2.8 * vein) * hot;
  gas.w += CLOUD_HAZE * mix(0.012, 1.0, uMood.x) * smoothstep(0.35, 0.8, body) * (0.15 + 0.85 * cover) * (0.3 + 1.6 * vein);

  vec4 farLight = vec4(0.0);
  vec4 farGas = vec4(0.0);
  for (int i = 0; i < PIECES; i++) {
    if (uPieceLook[i].x > 0.5) addPiece(d, uPieceAt[i], uPieceLook[i], farLight, farGas);
  }
  // Two irregular companion galaxies, low in the southern sky.
  for (int i = 0; i < 2; i++) {
    vec3 q = pieceSpace(d, i == 0 ? COMPANION_A : COMPANION_B, 0.6);
    if (q.z == 0.0 || dot(q.xy, q.xy) > 9.0) continue;
    float n = fbm(q.xy * 1.1 + float(i) * 9.0, 4);
    float bar = exp(-3.0 * dot(q.xy * vec2(1.0, 1.9), q.xy * vec2(1.0, 1.9))) * (0.45 + 0.9 * n);
    farLight += COMPANION * bar * vec4(0.7, 0.36, 1.0, 1.0);
    farGas.x += COMPANION * 0.7 * bar * smoothstep(0.6, 0.72, n);
  }
  addHero(d, light, gas);
  float clear = exp(-s.tau);
  light += farLight * clear;
  gas.xyw += farGas.xyw * clear;

  outLight = vec4(light.x, light.y / max(light.x, 1e-6), light.z, light.w / max(light.z, 1e-6));
  outGas = gas;
}
