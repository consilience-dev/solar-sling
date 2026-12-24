// A short sheet of gas from the tail of the loaded blade, thrown to the outer side of the turn. In the axes of the hull.
uniform vec3 uOut;
uniform vec3 uBack;
uniform vec3 uAcross;
out vec2 vAt;

void main() {
  // Across the blade, -1 to 1, and away from it, 0 to 1.
  vAt = vec2(position.x * 2.0, position.y + 0.5);
  float s = vAt.y;
  vec3 tail = vec3(0.0, 0.0, 2.6) + uAcross * vAt.x * (1.0 + 0.45 * s);
  vec3 p = tail + uOut * s * (1.6 - 0.6 * s) + uBack * s * s;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
