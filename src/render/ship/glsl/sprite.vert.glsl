#include <ship-common>
in vec3 iPos; // relative to the ship
in vec3 iAxis; // stretch direction, world axes
in vec4 iData; // half-size, stretch, age 0..1, kind
in vec2 iMisc; // brightness, seed
uniform float uNearFade;
out vec2 vUv;
flat out vec4 vData;
flat out vec2 vMisc;
void main() {
  vec3 world = (modelMatrix * vec4(iPos, 1.0)).xyz;
  vec3 v = shipViewDir(world);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 axis = iAxis - v * dot(iAxis, v);
  float len = length(axis);
  vec3 a = len > 1e-3 ? axis / len : up;
  vec3 b = normalize(cross(a, v));
  world += (b * position.x + a * position.y * (1.0 + iData.y * len)) * iData.x;
  vUv = position.xy;
  vData = iData;
  vMisc = iMisc;
  if (!isOrthographic) vMisc.x *= smoothstep(uNearFade * 0.3, uNearFade * 0.8, distance(world, cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
