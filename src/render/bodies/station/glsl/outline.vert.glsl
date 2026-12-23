#include <relativity>
#include <station-rig>
uniform vec2 uResolution;
uniform float uOutlinePx;
in vec4 aData;
out vec3 vRest;

void main() {
  vec4 world = modelMatrix * vec4(rigPoint(position, aData.y), 1.0);
  vRest = world.xyz;
  vec4 clip = projectionMatrix * viewMatrix * vec4(relWorldPosition(world.xyz), 1.0);
  vec3 n = mat3(viewMatrix) * mat3(modelMatrix) * rigVector(normal, aData.y);
  vec2 dir = (projectionMatrix * vec4(n, 0.0)).xy * uResolution;
  float len = length(dir);
  clip.xy += (len > 1e-4 ? dir / len : vec2(0.0)) * uOutlinePx * 2.0 / uResolution * clip.w;
  gl_Position = clip;
}
