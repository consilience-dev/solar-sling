uniform vec3 uPower;
uniform vec3 uPhase;
uniform vec3 uHeat;
uniform vec3 uWay;       // 1 or -1: which way each hoop turns
in float iAxis;          // 0 round the ship's right, 1 round its up, 2 round its back
out float vPlace;        // where on the hoop, in shares of the way from one light to the next
flat out vec2 vPower;    // light of the turn, light of the catch
flat out float vRest;
flat out float vWay;

void main() {
  int axis = int(iAxis + 0.5);
  // The torus lies round z. Each swap keeps its sense of turning.
  vec3 p = position * RADII[axis];
  p = axis == 0 ? p.zxy : axis == 1 ? p.yzx : p.xyz;
  vPlace = (uv.x * 6.2831853 - uPhase[axis]) * LIGHTS / 6.2831853;
  vPower = vec2(uPower[axis], uHeat[axis]);
  vWay = uWay[axis];
  vRest = axis == 1 ? REST : 0.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  // Nothing to see: no pixels.
  if (vPower.x + vPower.y + vRest < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
