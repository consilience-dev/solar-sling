in vec3 vLight;
out vec4 outColor;
void main() {
  vec2 p = 2.0 * gl_PointCoord - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  outColor = vec4(vLight * (exp(-r * 5.0) - 0.0067), 0.0);
}
