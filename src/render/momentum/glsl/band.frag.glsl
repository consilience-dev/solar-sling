#include <common>
#include <noise>
in vec2 vUv;
out vec4 outColor;

/**
 * The disc of the galaxy round the whole sky, level with the world, as a horizon. Painted once into a strip:
 * once round the sky to the right from straight ahead, and from BAND_REACH below the horizon to as far above it.
 */
void main() {
  float turn = vUv.x * TAU;
  float high = (vUv.y * 2.0 - 1.0) * BAND_REACH;
  float level = sqrt(1.0 - high * high);
  vec3 p = vec3(sin(turn), 0.0, -cos(turn));
  vec3 d = vec3(p.x * level, high, p.z * level);
  // Straight ahead the sky has its own.
  float mine = smoothstep(BAND_AHEAD.x, BAND_AHEAD.y, -d.z);
  float slow = fbm(p * 2.3 + 5.0, 3) - 0.5;
  float lat = d.y + 0.05 * slow;
  float cloud = fbm(vec3(d.x * 5.0, d.y * 11.0, d.z * 5.0), 4);
  float core = exp(-pow(lat / BAND_WIDE.x, 2.0));
  float halo = exp(-pow(lat / BAND_WIDE.y, 2.0));
  // A ragged lane of dust along the middle, as in the real one.
  float lane = exp(-pow((lat + 0.05 * (cloud - 0.5)) / 0.022, 2.0)) * smoothstep(0.36, 0.56, cloud);
  float light = core * (0.45 + 1.1 * cloud) * (1.0 - 0.8 * lane);
  vec3 c = mix(vec3(0.95, 0.3, 0.2), vec3(1.0, 0.62, 0.42), smoothstep(0.45, 1.0, light)) * light;
  outColor = vec4(mine * (c + vec3(0.42, 0.06, 0.13) * 0.5 * halo * (0.5 + cloud)), 1.0);
}
