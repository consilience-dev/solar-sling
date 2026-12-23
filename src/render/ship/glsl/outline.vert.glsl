uniform vec2 uResolution;
uniform float uOutlinePx;
in float aMat; // 1 on the dome
out float vDome;
out vec3 vNormalView;
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalMatrix * normal;
  vec2 dir = (projectionMatrix * vec4(n, 0.0)).xy * uResolution;
  float len = length(dir);
  clip.xy += (len > 1e-4 ? dir / len : vec2(0.0)) * uOutlinePx * 2.0 / uResolution * clip.w;
  vDome = aMat;
  vNormalView = normalize(n);
  gl_Position = clip;
}
