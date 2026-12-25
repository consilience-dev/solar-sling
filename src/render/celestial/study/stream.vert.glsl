in vec4 aOwn;             // angle round the stream, how far out, seed, brightness
uniform vec3 uBow[4];
uniform vec2 uWide;
uniform vec2 uSpan;
uniform float uClock, uTurns, uSpeed, uPixel;
out vec4 vAt;             // along, across, seed, brightness
out float vVeil;
out float vThin;

vec3 bow(float t) {
  float s = 1.0 - t;
  return s * s * s * uBow[0] + 3.0 * s * s * t * uBow[1] + 3.0 * s * t * t * uBow[2] + t * t * t * uBow[3];
}
float wide(float t) {
  // It narrows evenly for an eye at its end, and spreads where it leaves the star.
  float w = uWide.x * pow(uWide.y / uWide.x, pow(t, 0.72));
  return w * (1.0 + 1.6 * exp(-t * 26.0)) * mix(1.0, 0.35, smoothstep(0.94, 1.0, t));
}
vec3 thread(float t) {
  vec3 way = normalize(bow(min(t + 0.004, 1.0)) - bow(max(t - 0.004, 0.0)));
  vec3 side = normalize(cross(way, normalize(uBow[1] - uBow[3] + vec3(0.013, 0.021, 0.008))));
  vec3 up = cross(side, way);
  float seed = aOwn.z;
  float a = aOwn.x + 6.2831853 * uTurns * (0.35 * t + 0.65 * t * t) - uClock * 1.1;
  // Each thread strays by itself, more in the middle where nothing holds it.
  float free = 4.0 * t * (1.0 - t);
  a += free * (0.7 * sin(t * 9.0 + seed - uClock * 1.7) + 0.4 * sin(t * 21.0 + seed * 3.1 - uClock * 2.9));
  float r = aOwn.y * (1.0 + free * 0.55 * sin(t * 13.0 + seed * 1.7 - uClock * 2.2));
  vec2 sway = free * 1.3 * vec2(sin(t * 7.0 - uClock * 0.9), cos(t * 5.0 - uClock * 0.7));
  return bow(t) + wide(t) * (side * (cos(a) * r + sway.x) + up * (sin(a) * r + sway.y));
}
void main() {
  float t = position.x;
  vec3 p = thread(t);
  vec3 ahead = thread(min(t + 0.005, 1.0)) - thread(max(t - 0.005, 0.0));
  vec4 eye = viewMatrix * vec4(p, 1.0);
  vec3 across = normalize(cross((viewMatrix * vec4(ahead, 0.0)).xyz, eye.xyz) + 1e-6);
  vVeil = step(position.z, 0.0);
  float w = abs(position.z) * wide(t);
  // None is thinner than a pixel; it gets fainter instead.
  float least = 0.75 * uPixel * length(eye.xyz);
  vThin = min(1.0, w / least);
  eye.xyz += across * position.y * max(w, least);
  vAt = vec4(t, position.y, aOwn.z, aOwn.w);
  gl_Position = projectionMatrix * eye;
}
