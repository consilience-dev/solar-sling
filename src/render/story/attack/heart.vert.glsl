// The enemy's heart: a ball of molten rock under a crust. It swells as it charges.
uniform float uCharge; out vec3 vRock; out vec3 vFacing; out vec3 vWorld;
void main() {
  vec3 n = normalize(position); float lumps = 0.055 * n1(n * 2.6 + 3.0) + 0.02 * n1(n * 7.0);
  vec3 p = position * (0.72 + 0.34 * max(uCharge, -0.3)) * (1.0 + lumps); vRock = n * (1.0 + lumps);
  vec4 view = modelViewMatrix * vec4(p, 1.0); vFacing = vec3(dot(normalize(normalMatrix * n), normalize(-view.xyz)));
  vWorld = mat3(modelMatrix) * n; gl_Position = projectionMatrix * view;
}
