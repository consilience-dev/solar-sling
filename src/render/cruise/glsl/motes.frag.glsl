in vec2 vUv;
in vec3 vColor;
out vec4 outColor;
void main() {
  float across = 1.0 - vUv.y * vUv.y;
  float along = 1.0 - vUv.x * vUv.x * vUv.x * vUv.x;
  outColor = vec4(vColor * across * along, 1.0);
}
