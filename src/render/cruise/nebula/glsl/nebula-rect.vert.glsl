// Covers the box of one cloud on screen and hands each pixel its view ray, world axes.
uniform vec4 uRect; // x0, y0, x1, y1 in normalised device coordinates
out vec3 vRay;
void main() {
  vec2 ndc = mix(uRect.xy, uRect.zw, 0.5 * position.xy + 0.5);
  vec3 ray = vec3(ndc.x / projectionMatrix[0][0], ndc.y / projectionMatrix[1][1], -1.0);
  vRay = transpose(mat3(viewMatrix)) * ray;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
