// Each row is one function of the chunk, D runs along x. Also read back as floats and compared.
#include <relativity>
uniform vec2 uSize;
uniform int uRows;
uniform vec2 uLogD;      // log2 of D at the left and right edge
out vec4 outColor;

void main() {
  float x = gl_FragCoord.x / uSize.x;
  int row = int(gl_FragCoord.y / uSize.y * float(uRows));
  float D = exp2(mix(uLogD.x, uLogD.y, x));
  // The numbers for the direction rows sweep the whole circle instead.
  float a = 6.283185307 * x;
  vec3 d = vec3(sin(a) * 0.6, sin(a) * 0.8, cos(a));
  vec3 c = vec3(0.0);
  if (row == 0) c = relBlackbody(3500.0, D);
  if (row == 1) c = relBlackbody(5800.0, D);
  if (row == 2) c = relBlackbodyPoint(12000.0, D);
  if (row == 3) c = relLine(656.3, D);
  if (row == 4) c = relLine(500.7, D);
  if (row == 5) c = relLine(1875.0, D);
  if (row == 6) c = relLine(121.6, D);
  if (row == 7) c = relShiftRGB(vec3(0.8, 0.3, 0.1), D);
  if (row == 8) c = relSurface(vec3(0.8, 0.3, 0.1), 5800.0, D);
  if (row == 9) c = relSurface(vec3(0.1, 0.3, 0.8), 3500.0, D);
  if (row == 10) c = relAberrate(d);
  if (row == 11) c = relUnaberrate(d);
  if (row == 12) c = vec3(relDoppler(d), relDopplerApparent(d), 0.0);
  outColor = vec4(c, 1.0);
}
