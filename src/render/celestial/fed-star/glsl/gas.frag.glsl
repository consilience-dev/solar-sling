// BODY: the thick middle of the whirlpool, which stops a fast ship. TOP: the thin gas over it, which one can fly in.
// Every thread of gas keeps its own ring and goes round as fast as the star's pull wants it there, while all of them
// drift inward. So the inner gas laps the outer for ever and the picture never has to begin anew.
uniform sampler2D uThreads;    // one row for each thread: brightness round the ring, in four finenesses
uniform float uDrift[OCTAVES]; // how far the rows of each fineness have come in, wrapped
uniform float uLaps;           // angle of a thread = uLaps * (r / rim)^-1.5
uniform float uClock;
uniform float uOpen;           // 1 while the ship is in the thick gas
uniform vec4 uEdges;           // of the star, latitude of its caps, of the whirlpool: rim and end
uniform vec3 uIn, uMid, uOut, uThin, uStarlight;
in vec3 vAt;
in vec2 vPart;
in vec3 vEye;
in vec3 vFace;
out vec4 outColor;

const float TAU = 6.2831853;
const float ROW_COUNT = 256.0;
const float PITCH[OCTAVES] = float[](PITCHES);

// One fineness: `s` is ln(r / rim), counted on round the rim, and `turn` the angle in turns.
vec4 rings(int i, float s, float turn) {
  float v = s * PITCH[i] + uDrift[i];
  float j = floor(v), f = v - j;
  f = f * f * (3.0 - 2.0 * f);
  // The rim itself goes round in one piece.
  vec2 far = max((vec2(j, j + 1.0) - uDrift[i]) / PITCH[i], 0.0);
  vec2 lap = uLaps * exp(-1.5 * far) / TAU;
  vec2 y = (mod(vec2(j, j + 1.0) + float(i) * 43.0, ROW_COUNT) + 0.5) / ROW_COUNT;
  // The finest threads are short ones.
  float times = i > 6 ? 13.0 : i > 5 ? 5.0 : i > 4 ? 2.0 : 1.0;
  return mix(textureLod(uThreads, vec2(fract(times * (turn - lap.x)), y.x), 0.0),
             textureLod(uThreads, vec2(fract(times * (turn - lap.y)), y.y), 0.0), f);
}

// x = threads, y = clumps, both round 0. `blur` is how much of s one pixel stands for. The rim is narrow: broad threads
// would be as wide as all of it, so there `slim` takes them out.
vec2 pattern(float s, float turn, float blur, float slim, int from, int to) {
  vec4 broad = rings(0, s, turn);
  float clumps = (0.40 * broad.r + 0.24 * broad.g) * (1.0 - 0.7 * slim);
  // The clumps push the threads in and out a little, or they would be true circles.
  s += 0.030 * broad.b + 0.010 * broad.a;
  float fine = 0.0, all = 0.0, w = 1.0;
  for (int i = from; i < to; i++) {
    float seen = 1.0 - smoothstep(0.35, 1.1, blur * PITCH[i]);
    if (i < 4) seen *= 1.0 - 0.75 * slim;
    if (seen > 0.0) {
      vec4 t = rings(i, s, turn);
      fine += w * seen * (i == 1 ? t.g : i == 2 ? t.b : t.a);
    }
    all += w * w * mix(0.35, 1.0, seen);
    // Right over the gas only the finest are left to see, and they show how fast the ship goes.
    w *= i == 4 ? 1.5 : 0.92;
  }
  return vec2(1.9 * fine / sqrt(all) / 1.6, clumps);
}

vec3 hueAt(float s) {
  return s < 0.35 ? mix(uIn, uMid, smoothstep(0.0, 0.35, s)) : mix(uMid, uOut, smoothstep(0.35, 1.5, s));
}

void main() {
  // Where a sheet is seen edge on, a pixel can lie far beyond it.
  float s = clamp(vPart.x, -0.2, 3.0);
  float r = length(vAt.xz);
  float turn = atan(vAt.z, vAt.x) / TAU;
  float away = length(vEye);
  vec3 eye = vEye / away;
  float face = min(abs(dot(normalize(vFace), eye)), 1.0);
  float blur = length(vec2(dFdx(s), dFdy(s)));
#ifdef BODY
  // It opens round a ship in it, in a grain that the eye takes for thin gas.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (uOpen * (1.0 - smoothstep(60.0, 170.0, away)) > grain) discard;
  float isRim = exp(-max(r - uEdges.z, 0.0) / (0.035 * uEdges.z));
  vec2 c = pattern(s, turn, blur, isRim, 1, OCTAVES);
  // Under the skin lies hotter gas, which shows between the threads. It lies deeper, so it moves behind them.
  vec3 deep = vAt - eye * (0.02 * r / max(face, 0.22));
  float r2 = length(deep.xz);
  float s2 = mix(log(max(r2, 1.0) / uEdges.z), s, isRim);
  vec2 d = pattern(s2 + 3.0, atan(deep.z, deep.x) / TAU, blur, isRim, 1, 4);
  float skin = clamp(0.62 + 2.6 * c.x + 0.6 * c.y, 0.0, 1.0);
  float under = clamp(0.36 + 2.3 * d.x + 1.0 * d.y, 0.0, 1.5);
  float threads = clamp(0.30 + 2.7 * c.x + 0.45 * c.y, 0.0, 1.7);
  float warm = exp(-1.25 * max(s, 0.0));
  vec3 hue = hueAt(s);
  vec3 color = hue * (0.035 + 1.15 * threads * threads) * (0.30 + 0.95 * warm);
  color += (1.0 - skin) * mix(hue, uMid, 0.3) * under * under * (0.16 + 0.95 * warm);
  // The wall of the rim, where all of it piles up against the field, and the light of the star on it.
  float high = vPart.y;
  if (r < 1.2 * uEdges.z) {
    float wall = isRim * (0.55 + 0.45 * smoothstep(0.0, 0.8, 1.0 - abs(high)));
    color = mix(color, mix(uMid, uIn, smoothstep(0.1, 0.75, threads)) * (0.10 + 1.6 * threads * threads) + uStarlight * 0.06 * skin, 0.9 * wall);
  }
  // Seen along its skin there is more of it to see: a bright line where the thick gas ends, and one sees where to fly.
  float lip = pow(1.0 - face, 9.0);
  // The wall has it too, along both its edges, or it would be a line of dots where the skin is seen edge on.
  if (abs(high) < 0.9999) lip = max(lip, 0.9 * isRim * smoothstep(0.72, 0.98, abs(high)));
  color *= 0.72 + 0.55 * pow(1.0 - face, 3.0);
  color += mix(hue, uIn, 0.6) * lip * (0.35 + 1.1 * warm) * (0.7 + 0.8 * threads);
  outColor = vec4(color, 1.0);
#endif
#ifdef TOP
  // Layers further from the middle show other threads.
  float layer = floor(vPart.y + 0.5);
  vec2 c = pattern(s + 0.37 * layer, turn, blur + 0.004, 0.0, 1, 5);
  float wisps = clamp(0.10 + 2.0 * c.x + 1.5 * c.y, 0.0, 1.0);
  float edge = smoothstep(0.0, 0.14, s) * smoothstep(uEdges.w, 0.5 * uEdges.w, r);
  // Seen flat along it, or from inside it, a sheet would be a wall.
  float near = smoothstep(60.0, 500.0, away) * smoothstep(0.0, 0.14, abs(eye.y)) * smoothstep(0.004, 0.05, face);
  float cover = 0.24 * wisps * edge * near * (mod(layer, 3.0) < 0.5 ? 1.0 : mod(layer, 3.0) < 1.5 ? 0.7 : 0.45);
  cover = 1.0 - pow(1.0 - cover, 1.0 / max(abs(eye.y), 0.25));
  vec3 hue = mix(uThin, hueAt(s), 0.35);
  outColor = vec4(hue * (0.25 + 0.9 * exp(-s)) * cover, 0.45 * cover);
#endif
}
