// Small self-contained helpers for the ship. World axes throughout; the ship is never Doppler-shifted.
float shipHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float shipNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(shipHash(i), shipHash(i + vec3(1, 0, 0)), f.x),
        mix(shipHash(i + vec3(0, 1, 0)), shipHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(shipHash(i + vec3(0, 0, 1)), shipHash(i + vec3(1, 0, 1)), f.x),
        mix(shipHash(i + vec3(0, 1, 1)), shipHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float shipFbm(vec3 p) {
  return shipNoise(p) * 0.55 + shipNoise(p * 2.1 + 7.1) * 0.29 + shipNoise(p * 4.3 + 3.7) * 0.16;
}
// Unit vector from a world point to the camera, right for both the Transit and the Cruise camera.
vec3 shipViewDir(vec3 world) {
  return isOrthographic
    ? normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))
    : normalize(cameraPosition - world);
}
