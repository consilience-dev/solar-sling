// The air over the sky and round the edge of a planet. The ground has its own air in it and covers this.
precision highp float;
#include <relativity>
#include <voyage-air>
in vec3 vRay;
out vec4 outColor;
void main() {
  vec3 dir = relUnaberrate(normalize(vRay));
  vec2 way = airReach(dir);
  if (way.y <= way.x) discard;
  // Down to the ground, where there is some. The deepest basins lie lower than the smooth ball.
  float m = dot(uAirEye, dir);
  float low = uAirSize.x - BASIN;
  float d = m * m - dot(uAirEye, uAirEye) + low * low;
  float down = -m - sqrt(max(d, 0.0));
  if (d > 0.0 && down > way.x) way.y = min(way.y, down);
  vec3 left;
  vec3 light = airAlong(dir, way.x, way.y, SKY_STEPS, left);
  outColor = vec4(light, 1.0 - dot(left, vec3(0.3, 0.5, 0.2)));
}
