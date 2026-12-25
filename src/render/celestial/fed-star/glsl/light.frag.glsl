// The glow of the star: a thin bright air, and a wide soft light.
uniform float uGlow;
uniform float uRim; // of the gas, in radii
in vec2 vP;
in float vAway;
out vec4 outColor;

void main() {
  float r = length(vP);
  // From within the bowl it ends before the gas, which would cut through this flat picture of it.
  float edge = r / mix(uRim, WIDE, smoothstep(2.5, 6.0, vAway));
  if (edge > 1.0 || r < 0.6) discard;
  float up = max(r - 1.0, 0.0);
  float air = exp(-up * 26.0);
  float skirt = exp(-up * 4.5);
  float wide = 1.0 / (1.0 + 2.4 * up + 3.2 * up * up);
  float fade = 1.0 - edge;
  vec3 color = vec3(0.45, 0.8, 1.9) * air * 0.9;
  color += uGlow * (vec3(0.30, 0.52, 1.25) * skirt * 0.8 + vec3(0.20, 0.30, 0.85) * wide * 0.42);
  outColor = vec4(color * fade * fade * smoothstep(0.9, 1.0, r), 1.0);
}
