// The field wrapped round the hull: a clear bubble with a bright skin, so that its edge is plain and the ship shows.
uniform float uTime;
uniform float uLight;
uniform vec3 uColor;
in vec3 vUnit;
in vec3 vWorld;
in vec3 vNormal;
out vec4 outColor;

void main() {
  vec3 toEye = normalize(cameraPosition - vWorld);
  float facing = abs(dot(normalize(vNormal), toEye));
  float rim = pow(1.0 - facing, 3.0);
  // Bands of light that run round it with the roll.
  float bands = pow(0.5 + 0.5 * sin(atan(vUnit.y, vUnit.x) * 6.0 + vUnit.z * 5.0 - uTime * 30.0), 8.0);
  outColor = vec4(uColor * (0.03 + 0.9 * rim + 0.16 * bands * (1.0 - facing)) * uLight * GAIN, 1.0);
}
