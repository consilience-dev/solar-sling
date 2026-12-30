// Clouds with relief are looked at in one of four points in each picture, in turn. This fills the other three from the
// pictures before, moved with the eye, and makes many looks into one calm one. The same rule as in the WebGPU page.
precision highp float;
uniform sampler2D uLooks;
uniform highp sampler2D uLooksAway;
uniform sampler2D uPast;
uniform highp sampler2D uPastAway;  // x way to the cloud by its share, y looks so far, w its share
uniform ivec2 uTurn;
uniform vec4 uWent;                 // how far the eye went since then, in the units of the picture; w = 0: there is no past
uniform mat3 uEyeAxes;
uniform mat3 uPastAxes;
uniform vec2 uHalf;
uniform vec2 uPastHalf;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAway;
const float KEEP = 0.88;   // share of the past once it is long
const float WIDE = 1.7;    // how far the past may differ from what stands round it
const float TRUST = 0.6;   // how far a point without a look believes its own past
const float CALM = 6.0;    // so many looks until a point stands on its own

// The past, read so that it stays sharp however often it is moved.
vec4 pastAt(vec2 uv, vec2 size) {
  vec2 p = uv * size;
  vec2 c = floor(p - 0.5) + 0.5;
  vec2 f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 m = w1 + w2;
  vec2 a = (c - 1.0) / size;
  vec2 b = (c + w2 / m) / size;
  vec2 e = (c + 2.0) / size;
  vec4 k = vec4(m.x * w0.y, w0.x * m.y, w3.x * m.y, m.x * w3.y);
  float mid = m.x * m.y;
  vec4 s = texture(uPast, b) * mid + texture(uPast, vec2(b.x, a.y)) * k.x + texture(uPast, vec2(a.x, b.y)) * k.y;
  s += texture(uPast, vec2(e.x, b.y)) * k.z + texture(uPast, vec2(b.x, e.y)) * k.w;
  return s / (mid + k.x + k.y + k.z + k.w);
}
void main() {
  vec2 size = vec2(textureSize(uPast, 0));
  ivec2 me = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uLooks, 0) - 1;
  ivec2 px = min(me / 2, last);
  bool isMine = px * 2 + uTurn == me;
  // What the neighbours show is what this place can be. Their nearest cloud says how far away it is.
  vec4 m1 = vec4(0.0);
  vec4 m2 = vec4(0.0);
  vec4 guess = vec4(0.0);
  vec4 guessAway = vec4(0.0);
  float share = 0.0;
  float far = 60.0;
  for (int i = 0; i < 9; i++) {
    ivec2 q = clamp(px + ivec2(i % 3 - 1, i / 3 - 1), ivec2(0), last);
    vec4 v = texelFetch(uLooks, q, 0);
    float a = texelFetch(uLooksAway, q, 0).x;
    vec2 off = vec2(q * 2 + uTurn - me);
    float w = exp(-0.35 * dot(off, off));
    m1 += v;
    m2 += v * v;
    guess += v * w;
    guessAway += vec4(a, 0.0, 0.0, 1.0) * v.a * w;
    share += w;
    if (v.a > 0.02) far = min(far, a);
  }
  m1 /= 9.0;
  guess /= share;
  guessAway /= share;
  vec4 wide = WIDE * sqrt(max(m2 / 9.0 - m1 * m1, vec4(0.0))) + 0.004;
  outColor = guess;
  outAway = guessAway;
  if (uWent.w < 0.5) return;
  vec3 ray = uEyeAxes * vec3((gl_FragCoord.xy / size * 2.0 - 1.0) * uHalf, -1.0);
  vec3 then = transpose(uPastAxes) * (ray * exp2(min(far, 40.0)) + uWent.xyz);
  vec2 o = then.xy / max(-then.z, 1e-6) / uPastHalf;
  if (then.z >= 0.0 || abs(o.x) > 1.0 || abs(o.y) > 1.0) return;
  vec2 uv = o * 0.5 + 0.5;
  vec4 was = pastAt(uv, size);
  vec4 wasAway = texelFetch(uPastAway, min(ivec2(uv * size), ivec2(size) - 1), 0);
  float age = wasAway.y;
  vec4 held = clamp(was, m1 - wide, m1 + wide);
  if (!isMine) {
    // A cloud smaller than the room between the looks may stay. A wrong one is gone after a few pictures.
    outColor = max(mix(held, was, TRUST), 0.0);
    outAway = mix(guessAway, wasAway, TRUST);
    outAway.y = age;
    return;
  }
  // The first looks count as much as all before them. Later each is a small part.
  float now = max(1.0 - KEEP, 1.0 / (age + 2.0));
  vec4 look = mix(guess, texelFetch(uLooks, px, 0), clamp(age / CALM, 0.0, 1.0));
  outColor = max(mix(held, look, now), 0.0);
  outAway = mix(wasAway, guessAway, now);
  outAway.y = min(age + 1.0, 30.0);
}
