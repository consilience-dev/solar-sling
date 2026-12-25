precision highp float;
precision highp int;
// The sky near light speed: all that is ahead crowds into a blue bubble, with a rainbow round it, red gas outside and
// then black. Clouds and dust are painted once, by bake-*.frag.glsl, and only looked up and moved here.
uniform mat4 uUnproject;
uniform vec3 uAhead, uSide, uOver;  // the way of the ship, and two directions square to it
uniform float uStretch, uRing;
uniform float uCover, uRainbow, uBubble, uCloud;
uniform float uPush;                // -1 braking hard .. 1 speeding up hard
uniform vec4 uFlow;                 // two copies of the clouds that drift past: how far each is, and its weight
uniform float uEven;                // how much flatter the two are together, to be made up for
uniform vec4 uRound;                // how far round the way each copy is turned, as cosine and sine
uniform vec3 uWave;                 // a ring of dust thrown out from the point ahead: where it is, its light, and the light of the point
uniform vec2 uRise;                 // how far the two layers of the ring's dust have moved outward
uniform samplerCube uSky;
uniform sampler2D uDust;
in vec2 vAt;
out vec4 outColor;

const float TAU = 6.2831853;

vec3 rainbow(float t) {
  vec4 a = (vec4(t) - vec4(0.08, 0.25, 0.43, 0.60)) / vec4(0.13, 0.12, 0.10, 0.10);
  vec2 b = (vec2(t) - vec2(0.78, 0.98)) / vec2(0.12, 0.16);
  a = exp(-a * a); b = exp(-b * b);
  return a.x * vec3(0.35, 0.10, 1.10) + a.y * vec3(0.05, 0.45, 1.20) + a.z * vec3(0.05, 0.95, 0.55)
    + a.w * vec3(1.15, 0.90, 0.15) + b.x * vec3(1.30, 0.42, 0.06) + b.y * vec3(0.95, 0.05, 0.05);
}

// A direction from the tangent of half its angle to the way ahead, and the way round. Its axes are the ship's way and
// not the world's, so that nothing jumps where a crossing changes from the axes of one system to those of the next.
vec3 place(float slow, vec2 turn) {
  float s = slow * slow;
  return vec3(turn * 2.0 * slow, s - 1.0) / (1.0 + s);
}

vec3 clouds(vec3 a, vec3 ax, vec3 ay, vec3 b, vec3 bx, vec3 by) {
  // Two copies, each of which fades before it has moved so far that it looks drawn out.
  vec3 one = textureGrad(uSky, a, ax, ay).rgb, two = textureGrad(uSky, b, bx, by).rgb;
  vec3 mixed = one * one * uFlow.z + two * two * uFlow.w;
  // Two unlike pictures mixed are flatter than either. Drawing them out round their mean keeps the dark gaps dark.
  vec3 mean = textureLod(uSky, vec3(0.0, 0.0, -1.0), 12.0).rgb;
  mean *= mean * 1.2;
  return max(mean + (mixed - mean) * uEven, 0.0);
}

void main() {
  vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
  vec3 d = normalize(far.xyz / far.w);
  float along = dot(d, uAhead);
  vec2 off = vec2(dot(d, uSide), dot(d, uOver));
  float wide = max(length(off), 1e-5);
  vec2 turn = off / wide;
  float a = atan(wide, along), x = a / uRing;
  float slow = wide / max(1.0 + along, 1e-4);
  // Where each point of the sky would be seen at rest. Lookups need the slopes, and those exist only outside of branches.
  float rest = slow * uStretch;
  vec2 turn1 = vec2(uRound.x * turn.x - uRound.y * turn.y, uRound.y * turn.x + uRound.x * turn.y);
  vec2 turn2 = vec2(uRound.z * turn.x - uRound.w * turn.y, uRound.w * turn.x + uRound.z * turn.y);
  vec3 home1 = place(rest * uFlow.x, turn1), home2 = place(rest * uFlow.y, turn2);
  vec3 h1x = dFdx(home1), h1y = dFdy(home1), h2x = dFdx(home2), h2y = dFdy(home2);
  vec2 tx = dFdx(turn), ty = dFdy(turn);
  // The clouds outside are nearer, and follow at half the pace.
  float near = slow * sqrt(uStretch / 3.41);
  vec3 gas1 = place(near * uFlow.x, turn1), gas2 = place(near * uFlow.y, turn2);
  vec3 g1x = dFdx(gas1), g1y = dFdy(gas1), g2x = dFdx(gas2), g2y = dFdy(gas2);
  float ax = dFdx(a), ay = dFdy(a);

  vec3 c = vec3(0.0012, 0.0016, 0.004);
  vec3 blue = vec3(0.30, 0.58, 1.35);
  float push = max(uPush, 0.0), fast = 1.0 + 0.5 * push;
  float inside = 1.0 - smoothstep(0.80, 1.02, x);
  // The heart never gets too small to see: a ring that closes around it ends as one point of light.
  float heart = max(0.085 * uRing * (1.0 + 0.25 * uPush) * min(1.0, sqrt(0.52 / uRing)), 0.007);
  if (inside > 0.0 || a < 8.0 * heart) {
    // Ahead: a white heart, a glow that thins out, and the clouds of the far sky shone into blue.
    c += vec3(1.0, 1.15, 1.35) * 2.6 * fast * exp(-pow(a / heart, 1.3));
    c += blue * fast * (0.75 * exp(-x * 5.2) + 0.10 * exp(-x * 1.9)) * inside;
    float veil = clouds(home1, h1x, h1y, home2, h2x, h2y).b * 1.5;
    c += blue * vec3(0.55, 0.8, 1.0) * veil * 0.42 * inside * (0.35 + 1.2 * exp(-x * 2.0));
  }
  if (x > 0.42 && x < 1.6) {
    float round = atan(turn.y, turn.x) / TAU;
    vec2 ux = vec2((turn.x * tx.y - turn.y * tx.x) / TAU, ax * 11.0 / 8.0);
    vec2 uy = vec2((turn.x * ty.y - turn.y * ty.x) / TAU, ay * 11.0 / 8.0);
    vec2 uv = vec2(round, a * 11.0 / 8.0);
    // A slow layer bends the quick one, so the dust boils and does not slide past as one piece.
    vec4 slowly = textureGrad(uDust, uv - vec2(0.31, uRise.x), ux, uy);
    vec2 bend = vec2(0.010, 0.05) * (slowly.ga - 0.5);
    vec4 dusty = textureGrad(uDust, uv + bend - vec2(0.0, uRise.y), ux, uy);
    float heaps = (dusty.g - 0.5) / 0.8, edge = (slowly.a - 0.5) / 0.8, dust = dusty.r * 1.1;
    float uneven = 0.55 + 0.75 * slowly.b;
    // Pushing lifts the ring's edge like a flame that is blown on.
    float t = (x - 0.86 + 0.022 * heaps + 0.035 * edge) / (0.21 * (1.0 + 0.25 * push));
    float body = (t - 0.55) / 0.52;
    body = exp(-body * body);
    vec3 gold = mix(vec3(0.9, 0.85, 0.95), mix(vec3(1.25, 0.80, 0.42), vec3(0.95, 0.22, 0.08), smoothstep(0.45, 1.0, t)), smoothstep(0.0, 0.5, t));
    // It grows out of the sky: first its bright threads, then what lies between them.
    float thread = 1.5 * dust * dust + 0.9 * max(heaps, 0.0);
    float grown = mix(smoothstep(0.55, 1.3, thread), 1.0, uRainbow * uRainbow) * uRainbow;
    c += mix(rainbow(t), gold, 0.42) * body * uneven * (0.22 + thread) * 0.80 * grown * (1.0 + 0.6 * push);
    // The skin of the bubble: a thin line of light, and a glow that gathers inside it.
    // It is no circle: it wavers, and here and there it thins out.
    vec4 rim = textureGrad(uDust, vec2(round, 0.37 + 2.0 * uRise.x), vec2(ux.x, 0.0), vec2(uy.x, 0.0));
    float strong = smoothstep(0.25, 0.75, rim.a + 0.35 * (rim.g - 0.5));
    float skin = x - 0.80 - 0.022 * (rim.a - 0.5) - 0.012 * (rim.g - 0.5), line = skin / mix(0.012, 0.007, strong);
    c += vec3(0.45, 0.85, 1.6) * uBubble * (0.60 * mix(0.10, 1.0, strong) * exp(-line * line) + (skin < 0.0 ? 0.20 * exp(skin * 14.0) : 0.0)) * (0.35 + 0.65 * uneven);
  }
  float gone = uCloud * smoothstep(0.98, 1.35, x) * exp(-max(x - 1.15, 0.0) * 1.35);
  if (gone > 0.001) {
    // Outside: fine red gas that thins into black.
    vec3 gas = clouds(gas1, g1x, g1y, gas2, g2x, g2y) * 3.0;
    c += 0.62 * gone * (vec3(0.80, 0.07, 0.07) * gas.r + vec3(1.2, 0.36, 0.16) * gas.g);
  }
  float cover = uCover;
  if (cover < 1.0) {
    // The old sky gives way first where there is a cloud, and its last gaps close at the end.
    vec3 n = sqrt(clouds(gas1, g1x, g1y, gas2, g2x, g2y));
    cover = smoothstep(0.0, 1.0, clamp(1.7 * uCover - 0.7 * (1.0 - min(1.0, 1.1 * (inside > 0.5 ? n.b : n.r))), 0.0, 1.0));
  }
  // What crosses the threshold lies over either sky, so it is light alone.
  vec3 over = vec3(0.0);
  float behind = uWave.x - a;
  if (uWave.y > 0.0 && behind > -0.3 && behind < 1.4) {
    float wide = 0.10 + 0.34 * uWave.x;
    float round = atan(turn.y, turn.x) / TAU;
    vec2 ux = vec2((turn.x * tx.y - turn.y * tx.x) / TAU, ax * 0.5 / wide);
    vec2 uy = vec2((turn.x * ty.y - turn.y * ty.x) / TAU, ay * 0.5 / wide);
    vec4 dusty = textureGrad(uDust, vec2(round, 0.5 * behind / wide + 0.3), ux, uy);
    float heaps = (dusty.g - 0.5) / 0.8, dust = dusty.r * 1.1;
    float t = behind / wide + 0.30 * heaps + 0.22 * (dusty.a - 0.5);
    // Its front is sharp, and it thins out behind. Red goes first, as in the ring.
    float body = smoothstep(-0.10, 0.12, t) * exp(-max(t, 0.0) * 2.1);
    float edge = exp(-t * t * 160.0);
    over += uWave.y * (rainbow(1.0 - 0.9 * clamp(t * 0.9, 0.0, 1.0)) * body * (0.16 + 1.7 * dust * dust + 0.7 * max(heaps, 0.0))
      + vec3(1.0, 0.40, 0.12) * edge * (0.05 + 0.9 * dust));
  }
  if (uWave.z > 0.0) {
    float small = heart * (0.22 + 0.78 * uCover);
    over += uWave.z * (1.0 - cover) * (vec3(1.0, 1.15, 1.35) * 2.6 * exp(-pow(a / small, 1.3)) + blue * 0.5 * exp(-a / (4.0 * small)));
  }
  outColor = vec4(c * cover + over, cover);
}
