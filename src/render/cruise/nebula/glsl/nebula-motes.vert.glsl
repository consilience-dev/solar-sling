// Flecks of dust that stream past while the camera is inside a cloud. One quad per fleck, in a box that follows it.
#include <relativity>
uniform vec3 uTint;
uniform float uAmount;
uniform vec2 uPixel; // size of one pixel in normalised device coordinates
in vec4 aMote;       // place in the box, brightness
out vec3 vColor;
out vec2 vAcross;

void main() {
  vec3 cell = aMote.xyz * BOX;
  vec3 offset = mod(cell - uRelCamPos, BOX) - 0.5 * BOX;
  float dist = length(offset);
  vec3 tail = uRelBetaDir * uRelBeta * STREAK;
  vec4 a = projectionMatrix * viewMatrix * vec4(relWorldPosition(uRelCamPos + offset + tail), 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(relWorldPosition(uRelCamPos + offset - tail), 1.0);
  float fade = smoothstep(NEAR_FADE, 3.0 * NEAR_FADE, dist) * (1.0 - smoothstep(0.3 * BOX, 0.5 * BOX, dist));
  vColor = uTint * uAmount * aMote.w * fade;
  vAcross = vec2(2.0 * uv.x - 1.0, 2.0 * uv.y - 1.0);
  if (min(a.w, b.w) < 0.5 || uAmount <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 along = (a.xy / a.w - b.xy / b.w) / uPixel;
  float len = length(along);
  along = len > 0.01 ? along / len : vec2(1.0, 0.0);
  vec2 side = vec2(-along.y, along.x);
  float wide = clamp(WIDTH / dist / uPixel.y, 1.0, 5.0);
  vColor /= 1.0 + len / (LONG_PX * wide);
  vec4 mid = uv.x > 0.5 ? a : b;
  vec2 push = (side * vAcross.y + along * vAcross.x) * wide * uPixel;
  gl_Position = vec4(mid.xy + push * mid.w, mid.z, mid.w);
}
