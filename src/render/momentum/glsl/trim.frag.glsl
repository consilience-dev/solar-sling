#include <common>
uniform vec2 uLamps; // engine, belly
in vec3 vWorld;
in vec3 vNormal;
in vec3 vPaint;
flat in vec2 vGlow;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(cameraPosition - vWorld);
  float facing = saturate1(dot(n, toEye));
  if (vGlow.x > 0.0) {
    float power = vGlow.y < 0.5 ? 1.0 : vGlow.y < 1.5 ? uLamps.x : uLamps.y;
    outColor = vec4(vPaint * vGlow.x * power * (0.6 + 0.4 * facing), 1.0);
    return;
  }
  // Two steps of light, as on the rest of the ship. The paint never goes dark, because it tells the sides apart.
  float key = dot(n, normalize(vec3(-0.35, 0.75, 0.45)));
  float lit = 0.62 * smoothstep(0.1, 0.22, key) + 0.38 * smoothstep(0.6, 0.72, key);
  vec3 c = vPaint * (vec3(0.42, 0.38, 0.52) + vec3(0.85, 0.8, 0.7) * lit);
  c += vPaint * vec3(0.5, 0.7, 1.2) * 0.5 * pow(1.0 - facing, 3.0);
  outColor = vec4(c, 1.0);
}
