out vec3 vP;
out vec3 vN;
out vec3 vE;

void main() {
  vP = position;
  vN = normalMatrix * normal;
  vec4 e = modelViewMatrix * vec4(position, 1.0);
  vE = e.xyz;
  gl_Position = projectionMatrix * e;
}
