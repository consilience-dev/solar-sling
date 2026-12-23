#include <relativity>
#include <station-rig>
in vec3 aColor;
in vec4 aData; // material, rig, spill, phase
out vec3 vRest;
out vec3 vNormal;
out vec3 vLocal;
out vec2 vUv;
flat out vec3 vColor;
flat out vec3 vData; // material, spill, phase

void main() {
  vec4 world = modelMatrix * vec4(rigPoint(position, aData.y), 1.0);
  vRest = world.xyz;
  vNormal = mat3(modelMatrix) * rigVector(normal, aData.y);
  vLocal = normal;
  vUv = uv;
  vColor = aColor;
  vData = aData.xzw;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world.xyz), 1.0);
}
