in vec3 aLight;
out vec3 vLight;
void main() {
  vLight = aLight;
  // The banks are far out, so only the direction counts.
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
}
