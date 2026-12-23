#include <relativity>
uniform vec3 uObserver;
uniform vec3 uPaint;
uniform vec3 uSunDir;
in vec3 vRest;
in vec3 vNormal;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 dRest = normalize(vRest - uObserver);
  float day = smoothstep(-0.15, 0.9, dot(n, uSunDir));
  float bands = 0.8 + 0.2 * smoothstep(-0.2, 0.2, sin(n.y * SPHERE_BANDS));
  float rim = pow(1.0 - max(-dot(n, dRest), 0.0), 3.0);
  vec3 lit = uPaint * (bands * (0.06 + 1.1 * day)) + (0.25 + 0.75 * uPaint) * rim * (0.08 + 0.7 * day);
  outColor = vec4(relSurface(lit, SUN_TEMP_K, relDoppler(dRest)), 1.0);
}
