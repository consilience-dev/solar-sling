// The weather of a whole planet, drawn once: how much cloud there is, how high it stands, and which kind of gas shows.
// Red: cover. Green: how tall. Of a giant, blue is 0 for a dark belt to 1 for a pale zone, and alpha the red of a great
// spot. Over a ground, blue is how far the land lifts the clouds.
precision highp float;
precision highp sampler3D;
uniform sampler3D uNoise;  // smooth noise, 8 cells across, and its slope
uniform vec3 uSeed;
uniform vec4 uSpots[SPOTS];   // unit direction, and size in radians
uniform float uTurns[SPOTS];  // how strongly it turns, and which way
uniform float uBelts;
uniform vec3 uSun;
uniform float uLocked;
uniform float uCover;
uniform float uGreat;
uniform sampler2D uLift;
uniform int uSide;       // which side of the box, for a map without squeezed poles
in vec2 vAt;
out vec4 outColor;

vec4 waves(vec3 p, float often) {
  return texture(uNoise, (p * often + uSeed) / 8.0);
}
// Pushes a place along the lines of a flow that never piles up, so what it carries is drawn out and curled.
vec3 flow(vec3 p, float often, float much) {
  return normalize(p + cross(p, waves(p, often).yzw) * much);
}
vec3 turnRound(vec3 p, vec3 axis, float angle) {
  float c = cos(angle);
  return p * c + cross(axis, p) * sin(angle) + axis * dot(axis, p) * (1.0 - c);
}

#ifdef BANDS
float belts(float lat) {
  // Narrower toward the poles, and none like the next.
  float at = lat * uBelts * (1.0 + 0.25 * lat * lat);
  float a = sin(at * 2.0 + 0.8 + uSeed.x);
  float b = sin(at * 3.7 + uSeed.y) * 0.5;
  float c = sin(at * 7.9 + uSeed.z) * 0.25;
  float x = (a + b + c) * 0.62;
  return smoothstep(-0.62, 0.62, x + 0.15 * (1.0 - smoothstep(0.0, 0.12, abs(lat))));
}
void main() {
  float lon = (vAt.x - 0.5) * 6.28318531;
  float lat = (vAt.y - 0.5) * 3.14159265;
  vec3 dir = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
  vec3 p = dir;
  float red = 0.0;
  float pale = 0.0;
  float still = 0.0;
  for (int i = 0; i < SPOTS; i++) {
    vec3 s = uSpots[i].xyz;
    float size = uSpots[i].w;
    // Wider along the wind than across it.
    vec3 east = normalize(vec3(s.z, 0.0, -s.x));
    vec3 north = cross(s, east);
    vec2 q = vec2(dot(dir, east) * 0.56, dot(dir, north)) / size;
    float d = length(q);
    if (dot(dir, s) < 0.0 || d > 4.0) continue;
    // Around it the belts part.
    float push = exp(-d * d * 0.7);
    p = normalize(p + north * sign(q.y) * push * size * 0.35 * smoothstep(0.0, 0.5, abs(q.y)));
    p = turnRound(p, s, uTurns[i] * exp(-d * d * 1.6));
    float in0 = 1.0 - smoothstep(0.72, 1.02, d + 0.08 * waves(dir, 60.0).x);
    float ring = smoothstep(0.8, 1.1, d) * (1.0 - smoothstep(1.15, 1.7, d));
    // Coils inside it.
    float coil = 0.5 + 0.5 * sin(9.0 * d - atan(q.y, q.x) * 2.0 + 2.0 * waves(dir, 40.0).x);
    bool isGreat = i == 0 && uGreat > 0.0;
    red = max(red, isGreat ? in0 * (0.75 + 0.25 * coil) : 0.0);
    pale = max(pale, isGreat ? ring * 0.8 : in0 * (0.75 + 0.25 * coil));
    still = max(still, 1.0 - smoothstep(0.8, 1.6, d));
  }
  // Between two winds the edges of the belts curl, from wide coils down to threads. Along the wind everything is drawn
  // out, so the flow is taken from noise that is squeezed from pole to pole.
  float shear = 0.45 + 0.55 * smoothstep(0.2, 0.0, abs(belts(asin(clamp(p.y, -1.0, 1.0))) - 0.5) - 0.2);
  float loose = (1.0 - 0.8 * still) * shear;
  for (int k = 0; k < 3; k++) p = flow(p, 4.0, 0.0050 * loose);
  for (int k = 0; k < 5; k++) p = flow(p, 11.0, 0.0052 * loose);
  for (int k = 0; k < 7; k++) p = flow(p, 27.0, 0.0036 * loose);
  for (int k = 0; k < 7; k++) p = flow(p, 64.0, 0.0017 * loose);
  for (int k = 0; k < 4; k++) p = flow(p, 150.0, 0.0005 * loose);
  float at = asin(clamp(p.y, -1.0, 1.0));
  float tone = belts(at);
  // Threads drawn out along the wind, each lane with a shade of its own.
  vec3 drawn = p * vec3(1.0, 9.0, 1.0);
  float thread = waves(drawn, 5.0).x * 0.5 + waves(drawn, 13.0).x * 0.5 + waves(drawn, 31.0).x * 0.4 + waves(p * vec3(1.0, 5.0, 1.0), 70.0).x * 0.4 + waves(p * vec3(1.0, 3.0, 1.0), 170.0).x * 0.3;
  tone = clamp(mix(0.48, tone, 0.62) + 0.72 * thread, 0.0, 1.0);
  // Some of what wells up has more colour than the rest.
  float warm = 0.62 * smoothstep(0.05, 0.75, waves(drawn, 3.0).x + 0.6 * waves(drawn, 17.0).x + 0.35 * sin(at * uBelts * 1.7 + uSeed.y)) * (1.0 - smoothstep(0.5, 0.95, tone));
  // Toward the poles the belts break up into a field of small storms.
  float polar = smoothstep(0.95, 1.25, abs(lat));
  vec3 q = dir;
  for (int k = 0; k < 6; k++) q = flow(q, 18.0, 0.006);
  for (int k = 0; k < 4; k++) q = flow(q, 50.0, 0.0018);
  tone = mix(tone, 0.42 + 0.45 * waves(q, 16.0).x + 0.3 * waves(q, 40.0).x, polar);
  tone = mix(tone, 1.0, pale);
  float puff = waves(p, 60.0).x * 0.6 + waves(p, 150.0).x * 0.4;
  float cover = mix(0.3, 1.0, smoothstep(0.1, 0.75, tone + 0.3 * puff));
  cover = max(cover, max(red, pale));
  float tall = clamp(0.2 + 0.45 * tone + 0.5 * puff + 0.25 * red, 0.0, 1.0);
  outColor = vec4(cover, tall, tone, max(red, warm * (1.0 - pale) * (1.0 - polar)));
}
#else
void main() {
#ifdef BOX
  vec2 b = vAt * 2.0 - 1.0;
  vec3 dir = normalize(uSide == 0 ? vec3(1.0, -b.y, -b.x) : uSide == 1 ? vec3(-1.0, -b.y, b.x)
    : uSide == 2 ? vec3(b.x, 1.0, b.y) : uSide == 3 ? vec3(b.x, -1.0, -b.y)
    : uSide == 4 ? vec3(b.x, -b.y, 1.0) : vec3(-b.x, -b.y, -1.0));
  float lat = asin(clamp(dir.y, -1.0, 1.0));
  vec2 flatAt = vec2(0.5 + atan(dir.x, dir.z) / 6.28318531, 0.5 + lat / 3.14159265);
#else
  float lon = (vAt.x - 0.5) * 6.28318531;
  float lat = (vAt.y - 0.5) * 3.14159265;
  vec3 dir = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
  vec2 flatAt = vAt;
#endif
  vec3 p = dir;
  float storm = 0.0;
  float calm = 0.0;
  for (int i = 0; i < SPOTS; i++) {
    vec3 s = uSpots[i].xyz;
    float size = uSpots[i].w;
    float d = acos(clamp(dot(dir, s), -1.0, 1.0)) / size;
    if (d > 3.0) continue;
    vec3 east = normalize(vec3(s.z, 0.0, -s.x));
    vec3 north = cross(s, east);
    float round = atan(dot(dir, north), dot(dir, east));
    // Two arms that wind in toward the middle, with clear air between them.
    float arm = sin(2.0 * round * sign(uTurns[i]) + 5.5 * log(d + 0.12) + 1.6 * waves(dir, 9.0).x);
    float in0 = exp(-d * d * 1.1);
    storm = max(storm, in0 * smoothstep(-0.35, 0.75, arm));
    calm = max(calm, in0 * smoothstep(0.35, -0.6, arm));
    p = turnRound(p, s, uTurns[i] * exp(-d * d * 1.8));
  }
  for (int k = 0; k < 3; k++) p = flow(p, 3.0, 0.03);
  for (int k = 0; k < 3; k++) p = flow(p, 8.0, 0.011);
  for (int k = 0; k < 3; k++) p = flow(p, 24.0, 0.003);
  float n = 0.0;
  float much = 0.5;
  float often = 4.0;
  for (int k = 0; k < OCTAVES; k++) {
    n += much * waves(p * vec3(1.0, 1.35, 1.0), often).x;
    often *= 2.07;
    much *= 0.62;
  }
  // Rain at the equator, dry air on both sides of it, and storms beyond.
  float a = abs(lat + 0.05 * waves(dir, 2.0).x);
  float zone = 0.32 * exp(-a * a / 0.012) - 0.3 * exp(-pow((a - 0.42) / 0.17, 2.0)) + 0.16 * smoothstep(0.6, 0.95, a);
  // Under a star that never moves the air rises all day, and on the night side it sinks.
  float under = dot(dir, uSun);
  zone = mix(zone, 0.75 * smoothstep(0.45, 0.95, under) - 0.35 * smoothstep(0.1, -0.5, under), uLocked);
#ifdef TALL
  // Fronts: long bands where a slow wave that the wind has drawn out crosses zero, and more open sky between them.
  vec3 bent = p + 0.03 * waves(p, 9.0).yzw;
  float front = pow(clamp(1.0 - abs(waves(bent * vec3(1.0, 1.7, 1.0), 2.6).x) * 3.4, 0.0, 1.0), 2.0);
  float thread = pow(clamp(1.0 - abs(waves(bent * vec3(1.0, 2.2, 1.0) + 5.0, 9.0).x) * 2.4, 0.0, 1.0), 2.0);
  float x = n * 1.6 + zone + 0.5 * waves(dir + 11.0, 2.1).x + 0.62 * storm - 0.45 * calm
    + (0.34 * front + 0.24 * thread) * (0.5 + 1.2 * clamp(n + 0.25, 0.0, 1.0)) + 0.25;
  // Inside a front: ribs across it, and fields of cells 60 to 250 km wide with lanes between them.
  float rib = waves(bent * vec3(1.0, 1.5, 1.0) + 2.0, 42.0).x;
  float cells = waves(p + 0.004 * waves(p, 60.0).yzw + 8.0, 110.0).x;
  float cover = smoothstep(-0.14, 0.66, x + 0.34 * rib + 0.26 * cells);
  // Most of it lies low. Along fronts, in storms and where hot air rises it stands up.
  float warm = exp(-a * a / 0.03);
  float tall = clamp(0.1 + 0.55 * front * smoothstep(0.0, 0.5, x) + 0.45 * storm
    + (0.3 + 0.45 * warm) * smoothstep(0.1, 0.6, waves(p, 34.0).x + 0.4 * n) + 0.34 * rib + 0.34 * cells, 0.0, 1.0);
  // The thin ones ride ahead of the storms and along the wind.
  float thin = smoothstep(0.05, 0.75, waves(p, 5.0).x + 0.5 * waves(p * vec3(1.0, 2.0, 1.0), 13.0).x + 0.35 * storm + 0.12 * smoothstep(0.3, 0.7, a));
  outColor = vec4(cover, tall, texture(uLift, flatAt).r, thin);
#else
  float x = n * 1.5 + zone + 0.62 * storm - 0.45 * calm + (uCover - 0.5) * 1.3;
  float cover = smoothstep(-0.12, 0.62, x);
  float tall = clamp(0.18 + 0.75 * smoothstep(0.15, 1.0, x) * (0.6 + 0.6 * waves(dir, 40.0).x) + 0.25 * storm, 0.05, 1.0);
  outColor = vec4(cover, tall, texture(uLift, flatAt).r, 0.0);
#endif
}
#endif
