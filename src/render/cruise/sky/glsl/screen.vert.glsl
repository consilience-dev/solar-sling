// View ray for every pixel, world axes.
out vec3 vRay;
void main() {
  vec3 ray = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
  vRay = transpose(mat3(viewMatrix)) * ray;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
