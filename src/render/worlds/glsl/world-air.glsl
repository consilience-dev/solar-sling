// Thin air that gets thinner with height by a factor of e every uAir.y radii, worked out in closed form.
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAirColor;
uniform vec2 uAir; // how much of it there is straight up, and its height

// Air along a way that leaves the ground at this slope, against straight up.
float waMass(float mu) {
  float x = mu / sqrt(2.0 * uAir.y);
  float grazing = 1.1284 / (abs(x) + sqrt(x * x + 1.2732));
  float m = sqrt(1.5708 / uAir.y) * grazing;
  return m;
}

// Sunlight that is left where the sun stands this high: red when it is low, none in the dark.
vec3 waSun(float high) {
  float day = smoothstep(-0.10, 0.10, high);
  return uSunColor * day * exp(-uAirColor * uAir.x * min(waMass(max(high, 0.0)), 9.0) * 0.55);
}

vec3 waGlow(vec3 toEye, float high) {
  float along = -dot(toEye, uSunDir);
  float phase = 0.70 + 0.30 * along * along + 0.9 * pow(max(along, 0.0), 12.0);
  float dusk = smoothstep(-0.26, 0.16, high);
  vec3 low = exp(-uAirColor * uAir.x * min(waMass(max(high, 0.0)), 9.0) * 0.5);
  return uSunColor * dusk * phase * low;
}
