// Full screen. The fragment shader sets the depth.
out vec2 vUv;
out vec3 vRay;
void main() {
  vUv = 0.5 * position.xy + 0.5;
  vec3 ray = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
  vRay = transpose(mat3(viewMatrix)) * ray;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
