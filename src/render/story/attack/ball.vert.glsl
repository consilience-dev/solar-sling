// A recorded ball of fire always faces the camera.
in vec3 position; in vec4 iAt, iLook; in float iTorn;
uniform mat4 viewMatrix, projectionMatrix;
out vec2 vAt; flat out vec4 vLook; out float vAway; flat out vec2 vSunAt; uniform vec3 uSun, uFrom; flat out vec3 vBurst;
void main() {
  // The film's own frame grows with the fire: 1.2 times its size at that moment.
  float k = iLook.x, grown = 1.2 * pow((3.0 + 83.0 * k) / 86.0, 0.42);
  // Smoke is not on the film: in empty space it grows as fast as it began.
  if (iLook.z < 0.2) grown = 0.5 + 1.6 * k;
  vec4 p = viewMatrix * vec4(iAt.xyz, 1.0); float c = cos(iLook.y), s = sin(iLook.y);
  p.xy += mat2(c, s, -s, c) * position.xy * iAt.w * 0.5 * grown; p.z += iAt.w * 0.12;
  // Where the blast went off, in the same measure as vAt.
  vec4 c0 = viewMatrix * vec4(iAt.xyz, 1.0), b0 = viewMatrix * vec4(uFrom, 1.0);
  vBurst = vec3((b0.xy / b0.z * c0.z - c0.xy) * mat2(c, s, -s, c) / (iAt.w * 0.5 * grown), iTorn);
  // Where the sun is, as the turned picture sees it.
  vec3 sun = mat3(viewMatrix) * uSun; vSunAt = sun.xy * mat2(c, s, -s, c);
  vAt = position.xy * 0.5 + 0.5; vLook = iLook; vAway = -p.z; gl_Position = projectionMatrix * p;
}
