// Covers the box of one cloud on screen and hands each pixel its view ray, world axes.
// For a still it covers a strip of the still, and the rays are in the cloud's frame.
uniform vec4 uRect; // x0, y0, x1, y1 in normalised device coordinates
uniform bool uIsStill;
uniform mat3 uAxes; // right, up and forward of the still
uniform float uWide;
uniform float uDepthAt; // depth in normalised device coordinates
out vec3 vRay;
void main() {
  vec2 ndc = mix(uRect.xy, uRect.zw, 0.5 * position.xy + 0.5);
  vec3 ray = vec3(ndc.x / projectionMatrix[0][0], ndc.y / projectionMatrix[1][1], -1.0);
  vRay = uIsStill ? uAxes * vec3(ndc * uWide, 1.0) : transpose(mat3(viewMatrix)) * ray;
  gl_Position = vec4(ndc, uDepthAt, 1.0);
}
