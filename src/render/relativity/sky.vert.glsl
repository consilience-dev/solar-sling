uniform vec2 uTanHalfFov;
uniform mat3 uCamAxes;
out vec3 vRay;

void main() {
  vRay = uCamAxes * vec3(position.xy * uTanHalfFov, -1.0);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
