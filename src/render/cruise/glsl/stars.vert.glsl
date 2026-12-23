#include <relativity>
uniform float uPixelScale; // pixels per pixel of a 1080-line screen
in vec3 aStar;             // direction for a far star, place inside the repeating box for a near one
in vec3 aLight;            // temperature K, flux, 1 = near star
out vec3 vColor;
out float vSize;

void main() {
  vec3 offset = aStar * FAR_DISTANCE;
  float flux = aLight.y;
  if (aLight.z > 0.5) {
    // Near stars repeat every BOX units, so the field never ends and still slides past.
    offset = (fract(aStar - uRelCamPos / BOX + 0.5) - 0.5) * BOX;
    float dist = length(offset);
    float fade = 1.0 - smoothstep(0.36, 0.5, dist / BOX);
    float near = NEAR_REFERENCE / max(dist, 1.0);
    flux *= min(near * near, NEAR_MAX_GAIN) * fade;
  }
  float D = relDoppler(normalize(offset));
  vColor = flux * relBlackbodyPoint(aLight.x, D);
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  vSize = clamp(SIZE_MIN + SIZE_GAIN * sqrt(peak), SIZE_MIN, SIZE_MAX);
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(uRelCamPos + offset), 1.0);
  gl_PointSize = max(vSize * uPixelScale, 2.0);
  // Too faint to see: skip the pixels.
  if (peak < CUTOFF) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
