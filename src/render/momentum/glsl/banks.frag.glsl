#include <common>
#include <noise>
uniform float uGain;
uniform float uBand; // light of the galaxy's band
in vec3 vLight;
in vec3 vDir;
out vec4 outColor;

/** The disc of the galaxy round the whole sky, level with the world, as a horizon. */
vec3 band(vec3 d) {
  // Straight ahead the sky has its own.
  float mine = smoothstep(BAND_AHEAD.x, BAND_AHEAD.y, -d.z);
  float reach = abs(d.y);
  if (mine <= 0.0 || reach > 0.6) return vec3(0.0);
  vec3 p = normalize(vec3(d.x, 0.0, d.z));
  float slow = fbm(p * 2.3 + 5.0, 3) - 0.5;
  float lat = d.y + 0.05 * slow;
  float cloud = fbm(vec3(d.x * 5.0, d.y * 11.0, d.z * 5.0), 4);
  float core = exp(-pow(lat / BAND_WIDE.x, 2.0));
  float halo = exp(-pow(lat / BAND_WIDE.y, 2.0));
  // A ragged lane of dust along the middle, as in the real one.
  float lane = exp(-pow((lat + 0.05 * (cloud - 0.5)) / 0.022, 2.0)) * smoothstep(0.36, 0.56, cloud);
  float light = core * (0.45 + 1.1 * cloud) * (1.0 - 0.8 * lane);
  vec3 c = mix(vec3(0.95, 0.3, 0.2), vec3(1.0, 0.62, 0.42), smoothstep(0.45, 1.0, light)) * light;
  return mine * (c + vec3(0.42, 0.06, 0.13) * 0.5 * halo * (0.5 + cloud));
}

void main() { outColor = vec4(vLight * uGain + band(normalize(vDir)) * uBand, 1.0); }
