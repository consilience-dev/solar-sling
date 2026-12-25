// Stars that belong to a cloud: points at their own depth in it.
#include <relativity>
uniform mat3 uFrame;
uniform vec3 uEye;
uniform float uFade;
uniform float uScale; // pixels for each of a screen with 1080 lines
in vec4 aSpark;       // place in the cloud's own space, brightness
in vec3 aTint;
out vec3 vColor;
out float vSize;
void main() {
  vec3 rest = normalize(uFrame * vec3(aSpark.xy - uEye.xy, aSpark.z - uEye.z));
  vec3 seen = relAberrate(rest);
  vColor = uFade * aSpark.w * relSurface(aTint, 9000.0, relDoppler(rest));
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  vSize = clamp(5.0 + 9.0 * sqrt(peak), 5.0, 60.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(uRelCamPos + seen * 1000.0, 1.0);
  gl_Position.z = gl_Position.w;
  gl_PointSize = vSize * uScale;
}
