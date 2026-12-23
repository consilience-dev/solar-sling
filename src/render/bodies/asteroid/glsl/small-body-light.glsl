// Toon lighting shared by rocks and stations. World axes, rest frame.
uniform vec4 uLightPos[4]; // world position, weight
uniform vec3 uLightColor[4];
uniform vec4 uKey; // world direction, weight
const vec3 KEY_COLOR = vec3(1.0, 0.93, 0.86);
const vec3 SHADE = vec3(0.115, 0.085, 0.29);

vec3 bodyLightDir(int i, vec3 world) {
  vec3 to = uLightPos[i].xyz - world;
  return to / max(length(to), 1e-4);
}

/** Two soft-edged bands. `low` and `high` are the cosines where each band starts. */
float bodyBands(float d, float low, float high, float soft) {
  return 0.6 * smoothstep(low - soft, low + soft, d) + 0.4 * smoothstep(high - soft, high + soft, d);
}

vec3 bodyLight(vec3 n, vec3 world, float low, float high, float soft) {
  vec3 sum = KEY_COLOR * uKey.w * bodyBands(dot(n, uKey.xyz), low, high, soft);
  for (int i = 0; i < 4; i++) {
    if (uLightPos[i].w <= 0.0) continue;
    sum += uLightColor[i] * uLightPos[i].w * bodyBands(dot(n, bodyLightDir(i, world)), low, high, soft);
  }
  return sum;
}

/** Light wrapping around the silhouette from the brightest star. */
vec3 bodyRim(vec3 n, vec3 world, float ndv, float start) {
  float edge = smoothstep(start, 1.0, 1.0 - ndv);
  if (uLightPos[0].w <= 0.0) return KEY_COLOR * edge * 0.4;
  return uLightColor[0] * edge * smoothstep(-0.35, 0.5, dot(n, bodyLightDir(0, world)));
}

/** Unit vector from a world point to the camera, right for the Transit and the Cruise camera. */
vec3 bodyViewDir(vec3 world) {
  return isOrthographic
    ? normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))
    : normalize(cameraPosition - world);
}
