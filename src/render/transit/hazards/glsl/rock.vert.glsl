in float facet; // random shade of this triangle, 0..1
in vec4 iOrbit; // orbit radius, angle at t = 0, angular speed, rock radius
in vec4 iLook; // seed, tumble speed, shade, 1 = destroyed
uniform vec2 uCentre;
uniform float uSimTime;
out vec3 vWorld;
out vec2 vShade;
flat out vec2 vRadial;

#include <common>

void main() {
  float angle = iOrbit.y + iOrbit.z * uSimTime;
  vec2 radial = vec2(cos(angle), sin(angle));
  float seed = iLook.x;
  vec3 axis = normalize(vec3(sin(seed * 6.3), cos(seed * 4.1), sin(seed * 9.7) + 0.2));
  vec3 p = rotateAxis(position, axis, seed * 40.0 + uSimTime * iLook.y);
  p *= iOrbit.w * (1.0 - iLook.w);
  vec4 world = modelMatrix * vec4(uCentre + iOrbit.x * radial, 0.0, 1.0);
  world.xyz += p;
  vWorld = world.xyz;
  vShade = vec2(iLook.z, facet);
  vRadial = radial;
  gl_Position = projectionMatrix * viewMatrix * world;
}
