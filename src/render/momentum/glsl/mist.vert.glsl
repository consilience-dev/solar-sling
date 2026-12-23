// A wisp of gas: a long soft ribbon that turns its flat side to the camera.
uniform float uTime;
in vec4 iPlace; // middle, half length
in vec4 iWay;   // direction, light
in vec4 iWave;  // phase, size of the bends in shares of the length, 1 for a comet, warmth
in float iWide; // half width in shares of the length
out vec2 vP;
out float vLight;
flat out float vPhase;
flat out vec2 vKind;

vec3 bend(float t) {
  vec3 side = normalize(cross(iWay.xyz, abs(iWay.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 lift = cross(iWay.xyz, side);
  float a = iWave.x + t * 1.7 + uTime * DRIFT;
  return iPlace.xyz + iPlace.w * (iWay.xyz * t + iWave.y * (side * sin(a) + lift * cos(1.3 * a + iWave.x)));
}

void main() {
  vP = position.xy;
  vec3 p = bend(position.x);
  vec3 along = normalize(bend(position.x + 0.05) - p);
  vec3 toEye = cameraPosition - p;
  float away = length(toEye);
  vec3 across = normalize(cross(along, toEye / away) + 1e-5);
  // Threads that pass close to the camera fade before they can fill the screen.
  vLight = iWay.w * smoothstep(CLOSE.x, CLOSE.y, away);
  // Seen along its length a wisp would pile up into a bright spot.
  vLight *= smoothstep(0.1, 0.5, length(cross(iWay.xyz, toEye / away)));
  float wide = iWide * iPlace.w;
  vPhase = iWave.x;
  vKind = iWave.zw;
  gl_Position = projectionMatrix * viewMatrix * vec4(p + across * position.y * wide, 1.0);
}
