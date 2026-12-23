// Faces the camera at its place in the world.
uniform float uSize;
out vec2 vAt; // -1 to 1

void main() {
  vAt = position.xy * 2.0;
  vec4 middle = viewMatrix * vec4(modelMatrix[3].xyz, 1.0);
  gl_Position = projectionMatrix * (middle + vec4(vAt * uSize, 0.0, 0.0));
}
