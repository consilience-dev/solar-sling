// The strip is already built in world space, facing the camera.
in vec4 aColor; // premultiplied light, and the place across the strip, -1..1
out vec4 vColor;

void main() {
  vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
