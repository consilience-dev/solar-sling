// The shadows of a planet's clouds, for all that stands on its ground. It needs voyage-air.
#ifdef FINE
uniform samplerCube uWeatherBox;
#else
uniform sampler2D uWeather;   // see voyage/clouds.ts
#endif
uniform mediump sampler3D uCloudNoise;
uniform vec3 uCloudAt;
uniform float uTile;
uniform float uCloudHigh;

#ifdef TALL
#include <cloud-tall>
float cloudOpen(vec3 up, float high, vec3 toEye, float far, float pixel) {
  float sunUp = dot(up, uAirSun);
  if (sunUp < -0.02) return 1.0;
  float rise = max(sunUp, 0.07);
  float foot = far * pixel * 0.001;
  float known = smoothstep(0.11, 0.025, foot / uTile);
  vec3 point = uCloudAt - toEye * far * 0.001;
  vec3 warp = tallWarp(point, foot);
  float lift = LIFT * textureLod(uWeatherBox, uTallAxis * up, 2.0).z;
  // Through the low decks, and through the towers farther toward the sun.
  float depth = 0.0;
  for (int k = 0; k < 2; k++) {
    float way = (TALL_BASE + lift + (k == 0 ? 0.7 : 4.6) - high) / rise;
    if (way <= 0.0) continue;
    vec3 q = up * (uAirSize.x + high) + uAirSun * way;
    float ql = length(q);
    vec4 there = tallPlace(q / ql + warp, point + uAirSun * way, foot);
    float x = (ql - uAirSize.x - there.z) / there.y;
    if (x < 1.0 && there.x > 0.01) depth += tallAt(point + uAirSun * way, max(x, 0.12), there, known, foot, false) * (k == 0 ? 1.0 : 1.3);
  }
  return 1.0 - 0.9 * smoothstep(0.06, 0.6, depth);
}
#elif defined(FINE)
float cloudOpen(vec3 up, float high, vec3 toEye, float far, float pixel) {
  float rise = max(dot(up, uAirSun), 0.07);
  float cloud = uCloudHigh + LIFT * textureLod(uWeatherBox, up, 2.0).z;
  float way = max(cloud - high, 0.0) / rise;
  if (way <= 0.0) return 1.0;
  vec3 place = uCloudAt - toEye * far * 0.001 + uAirSun * way;
  vec3 n0 = texture(uCloudNoise, place / (uTile * 6.0)).xzw - vec3(0.5, 0.5, 0.4);
  vec3 above = up + (uAirSun * way + n0 * ASTRAY) / uAirSize.x;
  float cover = textureLod(uWeatherBox, above, max(0.0, log2(far * pixel * 0.0001))).x;
  if (cover < 0.01) return 1.0;
  float known = smoothstep(0.11, 0.025, far * pixel * 0.001 / uTile);
  float field = texture(uCloudNoise, place / (uTile * 8.0)).z;
  float n = 0.5 + (texture(uCloudNoise, place / uTile).x - 0.5) * mix(0.35, 1.25, smoothstep(0.36, 0.62, field)) + 0.55 * (field - 0.5);
  float d = clamp((n - mix(1.0, 0.16, cover)) / 0.3, 0.0, 1.0);
  return 1.0 - 0.82 * smoothstep(0.1, 0.75, mix(cover, d, known));
}
#else
// The share of the star's light that no cloud takes on its way to a place `high` km over the radius and `far` m from the
// eye. The same clouds as in clouds.frag.glsl.
float cloudOpen(vec3 up, float high, vec3 toEye, float far, float pixel) {
  float rise = max(dot(up, uAirSun), 0.07);
  vec2 at = vec2(0.5 + atan(up.x, up.z) / 6.28318531, 0.5 + asin(clamp(up.y, -1.0, 1.0)) / 3.14159265);
  float cloud = uCloudHigh + LIFT * textureLod(uWeather, at, 2.0).z;
  float way = max(cloud - high, 0.0) / rise;
  vec3 above = normalize(up * uAirSize.x + uAirSun * way);
  at = vec2(0.5 + atan(above.x, above.z) / 6.28318531, 0.5 + asin(clamp(above.y, -1.0, 1.0)) / 3.14159265);
  float cover = textureLod(uWeather, at, max(0.0, log2(far * pixel * 0.0001))).x;
  vec3 place = uCloudAt - toEye * far * 0.001 + uAirSun * way;
  float known = smoothstep(0.5, 0.12, far * pixel * 0.001 / uTile);
  float field = texture(uCloudNoise, place / (uTile * 8.0)).z;
  float n = 0.5 + (texture(uCloudNoise, place / uTile).x - 0.5) * mix(0.35, 1.25, smoothstep(0.36, 0.62, field)) + 0.55 * (field - 0.5);
  float d = clamp((n - mix(1.0, 0.16, cover)) / 0.3, 0.0, 1.0);
  return 1.0 - 0.82 * smoothstep(0.1, 0.75, mix(cover, d, known));
}
#endif
