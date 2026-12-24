uniform float uPower;
uniform vec3 uCore;
uniform vec3 uEdge;
in vec2 vAt;
out vec4 outColor;
void main() {
  float r = length(vAt);
  float light = exp(-r * r * 70.0) * 3.2;
  float halo = exp(-r * 6.0) * (1.0 - smoothstep(0.6, 1.0, r)) * 0.6;
  outColor = vec4((uCore * light + uEdge * halo) * uPower, 0.0);
}
