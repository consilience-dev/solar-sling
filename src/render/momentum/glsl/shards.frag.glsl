uniform vec3 uRock;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vAt;
flat in float vInner;
flat in float vAge;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(cameraPosition - vWorld);
  float key = max(0.0, dot(n, normalize(vec3(-0.35, 0.75, 0.45))));
  float rim = pow(1.0 - max(0.0, dot(n, toEye)), 2.0);
  vec3 c = uRock * uRock * (0.25 + 1.1 * key);
  // Only the faces that were inside the rock glow, brightest where they are cracked, and they cool down.
  float hot = pow(1.0 - vAge, 2.0) * vInner;
  float a = sin(vAt.x * 5.0 + 2.0 * sin(vAt.y * 4.0) + vInner * 3.0) + 0.6 * sin(vAt.z * 9.0 + 2.0 * sin(vAt.x * 7.0));
  float cracks = 1.0 - smoothstep(0.0, 0.2, abs(a));
  c += vec3(1.0, 0.27, 0.05) * hot * (0.05 + 2.2 * cracks);
  c += vec3(0.5, 0.7, 1.0) * 0.12 * rim;
  outColor = vec4(c, 1.0);
}
