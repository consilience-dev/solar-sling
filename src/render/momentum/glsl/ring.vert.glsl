// A ring stands at its true place, like the rocks round it. Turns the unit shape into the world.
in vec4 iPlace;  // middle, radius
in vec3 iNormal; // which way it faces
in vec3 iColor;
in vec4 iState;  // light, share of a chain's time or -1, number or 0, phase of a buoy
in vec4 iRim;    // light of the outside, and how far it is broken into dashes
out vec3 vWorld;
out vec3 vNormal;
out vec2 vTurn;  // round the ring, round the tube, both 0 to 1
flat out vec3 vColor;
flat out vec4 vState;
flat out vec4 vRim;

void main() {
  vec3 side = cross(vec3(0.0, 1.0, 0.0), iNormal);
  // A ring that lies flat has no side of its own.
  side = dot(side, side) < 1e-6 ? vec3(1.0, 0.0, 0.0) : normalize(side);
  mat3 frame = mat3(side, cross(iNormal, side), iNormal);
  vWorld = iPlace.xyz + frame * position * iPlace.w;
  vNormal = frame * normal;
  vTurn = uv;
  vColor = iColor;
  vState = iState;
  vRim = iRim;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
