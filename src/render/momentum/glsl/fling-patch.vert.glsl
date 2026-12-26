// A sheet along the stream at its place in the world, turned about that toward the camera.
uniform vec3 uStream; // which way the gas goes there, a unit vector
uniform vec2 uHalf; // half as long and half as wide as this, cu
out vec2 vAt; // along the stream, and across it, -1 to 1

void main() {
  vAt = position.xy * 2.0;
  vec3 middle = modelMatrix[3].xyz;
  vec3 across = cross(uStream, normalize(cameraPosition - middle));
  // Seen along the stream it has no side, so it takes any.
  across = dot(across, across) > 1e-4 ? normalize(across) : vec3(0.0, 1.0, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(middle + uStream * vAt.x * uHalf.x + across * vAt.y * uHalf.y, 1.0);
}
