uniform vec3 uFrom;
uniform float uSize;
out vec2 vAt;
void main() {
  vAt = position.xy;
  gl_Position = projectionMatrix * (viewMatrix * vec4(uFrom, 1.0) + vec4(position.xy * uSize, 0.0, 0.0));
}
