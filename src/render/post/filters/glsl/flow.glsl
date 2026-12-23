// Direction of the brush at a pixel, from the smoothed tensor.
#include <common>

struct Flow {
  vec2 along; // unit vector along the stroke
  float strength; // 0 = no direction, 1 = one clear direction
  float loose; // 1 = paint freely, 0 = small high-contrast things such as the ship, leave them alone
};

/** rest.xy: strength and scale of a faint made-up flow, so empty sky is brushed in slow curves. rest.zw: contrast where paint thins out. */
Flow flowFrom(vec3 tensor, vec2 pixel, vec4 rest) {
  float contrast = sqrt(tensor.x + tensor.y);
  vec2 p = pixel * rest.y;
  float angle = 0.6 + 1.1 * sin(p.x + 1.3 * sin(0.7 * p.y)) + 0.9 * sin(1.2 * p.y - 0.6 * p.x);
  vec2 across = vec2(-sin(angle), cos(angle));
  tensor += rest.x * vec3(across * across, across.x * across.y);

  float mean = 0.5 * (tensor.x + tensor.y);
  float spread = length(vec2(0.5 * (tensor.x - tensor.y), tensor.z));
  float theta = 0.5 * atan(2.0 * tensor.z, tensor.x - tensor.y); // across the stroke
  return Flow(vec2(-sin(theta), cos(theta)), spread / max(mean, 1e-9), 1.0 - smoothstep(rest.z, rest.w, contrast));
}
