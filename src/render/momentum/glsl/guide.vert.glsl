// The buoys of the ship's computer: arrow heads in a row, the safe way through a system.
uniform float uTime;
uniform vec3 uShip;
in vec4 iPlace; // middle, and how far along the way in shares of a run of light
in vec3 iWay;   // where the way leads from here
out vec3 vNormal;
out vec3 vWorld;
flat out float vLight;
flat out float vBeat;

void main() {
  float eye = distance(cameraPosition, iPlace.xyz);
  float ship = distance(uShip, iPlace.xyz);
  // Far away one stays a few pixels large. One that is flown past is out of the way of the eye.
  float size = max(SIZE, eye * LEAST) * smoothstep(ROOM.x, ROOM.y, min(eye, ship));
  vLight = smoothstep(LOOK.y, LOOK.x, ship);
  if (vLight <= 0.0) size = 0.0;
  vBeat = pow(fract(iPlace.w - uTime * RUNS), 6.0);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), iWay));
  mat3 frame = mat3(side, cross(iWay, side), iWay);
  vWorld = iPlace.xyz + frame * position * size;
  vNormal = frame * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
