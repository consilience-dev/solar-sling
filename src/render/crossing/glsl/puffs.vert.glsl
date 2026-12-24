// Balls of fire along the drive's line, each a disc that faces the camera, so that the fire is round from every side.
uniform vec3 uFrom;
uniform vec3 uWay;
uniform float uLength;
uniform float uWide;
uniform float uClock;
out vec2 vAt;
out float vLight;
flat out float vSeed;
void main() {
  float along = float(gl_InstanceID) / PUFFS + uClock * FLOW;
  float s = fract(along);
  vSeed = float(gl_InstanceID) + PUFFS * mod(floor(along), 31.0);
  // Closer together near the engine, where they are small.
  float place = s * s;
  vec4 at = viewMatrix * vec4(uFrom + uWay * uLength * place, 1.0);
  float wide = uWide * (0.6 + SPREAD * place);
  vAt = position.xy;
  float near = smoothstep(NEAR.x, NEAR.y, -at.z - 0.3 * wide);
  vLight = near * smoothstep(0.0, 0.12, s) * pow(1.0 - s, 1.3) / (1.0 + 1.2 * place * SPREAD);
  gl_Position = projectionMatrix * (at + vec4(position.xy * wide, 0.0, 0.0));
  if (vLight <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
