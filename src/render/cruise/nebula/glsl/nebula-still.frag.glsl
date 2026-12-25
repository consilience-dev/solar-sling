// Lays the still of a cloud where the cloud is now, and gives it the colours of this moment. Alpha is how much it hides.
#include <relativity>
#include <nebula-light>
uniform vec3 uOrigin;   // camera in the cloud's frame
uniform mat3 uToLocal;  // world directions to the cloud's frame
uniform vec3 uFrom;     // where the still was painted from, cloud's frame
uniform mat3 uAxes;     // right, up and forward of the still, cloud's frame
uniform float uWide;    // tangent of half its angle
uniform sampler2D uGlow;
uniform sampler2D uRim;
in vec3 vRay;
out vec4 outColor;

void main() {
  outColor = vec4(0.0);
  vec3 seen = normalize(vRay);
  vec3 rd = uToLocal * relUnaberrate(seen);
  // The still stands upright through the middle of the cloud, so it slides rightly for what is at that depth.
  float toward = dot(rd, uAxes[2]);
  vec3 at = uOrigin - rd * dot(uOrigin, uAxes[2]) / max(toward, 1e-3);
  vec3 q = (at - uFrom) * uAxes;
  vec2 uv = 0.5 + 0.5 * q.xy / (q.z * uWide);
  vec4 glow = texture(uGlow, uv);
  vec4 rim = texture(uRim, uv);
  if (toward <= 0.0 || any(greaterThan(abs(uv - 0.5), vec2(0.5)))) return;
  outColor = vec4(cloudLight(glow, rim.xy, relDopplerApparent(seen)), 1.0 - rim.z);
}
