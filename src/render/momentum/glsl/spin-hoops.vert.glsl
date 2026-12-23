uniform vec3 uPower;
uniform vec3 uPhase;
uniform vec3 uHeat;
uniform vec3 uWay;       // 1 or -1: which way each wheel turns
in vec2 aBand;           // turns about: 0 the ship's right, 1 its up, 2 its back; how far round it, rad
out float vPlace;        // along the band, in shares of the way from one light to the next
flat out vec2 vPower;    // light of the turn, glow of the brake
flat out float vRest;
flat out float vWay;

void main() {
  int axis = int(aBand.x + 0.5);
  vPlace = (aBand.y - uPhase[axis]) * LIGHTS / 6.2831853;
  vPower = vec2(uPower[axis], uHeat[axis]);
  vWay = uWay[axis];
  vRest = axis == 1 ? REST : 0.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // Nothing to see: no pixels.
  if (vPower.x + vPower.y + vRest < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
