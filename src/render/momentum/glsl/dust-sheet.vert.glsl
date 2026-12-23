in vec2 aPlace;  // -1 to 1 across the sheet, 0 to 1 along it
out vec2 vPlace;
out vec3 vWorld;

void main() {
  vPlace = aPlace;
  vWorld = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
