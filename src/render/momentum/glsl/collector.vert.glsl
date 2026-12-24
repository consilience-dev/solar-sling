// The panels of the collector. Each swings out from its hinge at the rim, one after the other.
uniform float uOut; // 0 folded, 1 spread
in vec3 aPanel; // share of the way across a panel, share of the way out, and which panel: side times (1 + number)
out vec2 vAt;
out vec3 vWorld;
out vec3 vNormal;
flat out float vPanel;

void main() {
  vAt = aPanel.xy;
  float side = sign(aPanel.z);
  float k = abs(aPanel.z) - 1.0;
  vPanel = k;
  // Folded they lie on each other and point to the tail. The foremost one has the longest way.
  float turn = mix(TAIL, mix(FRONT, BACK, k / (PANELS - 1.0)), uOut);
  float far = LENGTH * (0.25 + 0.75 * uOut) * vAt.y;
  float half_ = mix(0.05, WIDE, vAt.y) * (vAt.x - 0.5) * 2.0;
  vec3 out_ = vec3(cos(turn) * cos(LIFT), sin(LIFT), sin(turn) * cos(LIFT));
  vec3 across = vec3(-sin(turn), 0.0, cos(turn));
  // A little like a leaf: its edges hang down, and its tip bends up.
  vec3 p = HINGE + out_ * far + across * half_;
  p.y += 0.14 * vAt.y * vAt.y - 0.5 * half_ * half_ - 0.012 * k;
  vec3 n = normalize(cross(across, out_));
  p.x *= side;
  n.x *= side;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * (n.y < 0.0 ? -n : n);
  gl_Position = projectionMatrix * viewMatrix * world;
}
