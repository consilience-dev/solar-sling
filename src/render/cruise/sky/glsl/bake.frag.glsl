// The sky at rest as physical quantities, for one face of the cube maps.
// outLight: old starlight and its temperature, young starlight and its temperature (10,000 K).
// outGas: hydrogen, oxygen, how much dust hides the far stars, starlight scattered by dust.
#include <common>
#include <noise>
uniform sampler2D uStars; // what march.frag.glsl summed up: old starlight and its heat, young starlight and its heat
uniform sampler2D uDust;  // and gas, how much dust is in the way, light scattered by it
uniform vec2 uSummed;     // scale from a pixel here to a place in those two, and the offset of the border around them
uniform vec2 uGain;       // brings the light of this place into display range, and the level below which it sinks
uniform vec2 uClouds;     // strength of the painted hydrogen and oxygen clouds
uniform vec4 uPieceAt[PIECES];   // direction, angular radius
uniform vec4 uPieceLook[PIECES]; // kind, seed, tilt, strength
uniform vec3 uMood;       // factors on the painted clouds, the glow of the galaxy, and its dust lanes
uniform vec4 uHeroAt;     // the subject of this place: direction, angular radius
uniform vec4 uHeroLook;   // its number, noise offset, tilt, flattening
uniform vec2 uHeroStars;  // temperature of its stars in 10,000 K, a random number
in vec3 vRay;
layout(location = 0) out vec4 outLight;
layout(location = 1) out vec4 outGas;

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

#include <skybrush>
#include <skyhero>

void main() {
  vec3 d = normalize(vRay);
  vec3 bend = brush(d);
  vec2 summed = gl_FragCoord.xy * uSummed.x + uSummed.y;
  vec4 stars = textureLod(uStars, summed, 0.0);
  vec3 dust = textureLod(uDust, summed, 0.0).xyz;

  // A painter's contrast: the darkest parts of the glow sink a little, the bright ones stay.
  float level = uGain.x * (stars.x + stars.z);
  float gain = uGain.x * pow(level / (level + uGain.y), CONTRAST);
  vec4 light = uMood.y * gain * stars;
  vec4 gas = vec4(uMood.y * uGain.x * dust.x, 0.0, GALAXY_HIDE * dust.y, uMood.y * gain * dust.z);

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

  // Threads and torn edges down to what a fine display can show, along the folds that the clouds have already.
  vec3 q = p * THREAD_SCALE + 0.6 * bend;
  float thread = ridgedFbm(q + 0.8 * vec3(fbm(q * 0.7 + 3.0, 3), fbm(q * 0.7 + 19.0, 3), 0.0), 6);
  float torn = fbm(q * 2.6 + 41.0, 5);
  // Some of the gas stays calm: a sky that is busy everywhere has nothing to look at.
  float calm = smoothstep(0.38, 0.6, fbm(d * 1.4 + uSeed.zyx + 9.0, 3));
  float fine = mix(1.0, (0.3 + THREAD_GAIN * thread * thread) * (0.55 + 0.9 * smoothstep(0.3, 0.7, torn)), THREADS * mix(0.3, 1.0, calm));
  gas.xyw *= fine;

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
  float clear = exp(-dust.y);
  light += farLight * clear;
  gas.xyw += farGas.xyw * clear;

  outLight = vec4(light.x, light.y / max(light.x, 1e-6), light.z, light.w / max(light.z, 1e-6));
  outGas = gas;
}
