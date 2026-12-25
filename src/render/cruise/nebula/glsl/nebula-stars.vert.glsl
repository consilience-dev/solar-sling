// Stars born inside the clouds. The gas in front of them dims them.
#include <relativity>
uniform sampler2D uClouds;
uniform sampler2D uStills; // of far clouds, very small: alpha is what they hide
uniform float uPixelScale;
in vec2 aLight; // temperature in K, flux
out vec3 vColor;
out float vSize;

void main() {
  vec3 dir = normalize(position - uRelCamPos);
  float dist = distance(position, uRelCamPos);
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(position), 1.0);
  vec2 uv = 0.5 * gl_Position.xy / gl_Position.w + 0.5;
  uv = clamp(uv, 0.0, 1.0);
  float through = textureLod(uClouds, uv, 0.0).a * (1.0 - textureLod(uStills, uv, 0.0).a);
  // The star sits in the middle of its cloud: half of the gas on this line is behind it.
  float dim = mix(0.12, 1.0, sqrt(through));
  vColor = aLight.y * dim * relBlackbodyPoint(aLight.x, relDoppler(dir)) * smoothstep(NEAR_FADE, 6.0 * NEAR_FADE, dist);
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  vSize = clamp(SIZE_MIN + SIZE_GAIN * sqrt(peak), SIZE_MIN, SIZE_MAX) * uPixelScale;
  gl_PointSize = max(vSize, 2.0);
}
