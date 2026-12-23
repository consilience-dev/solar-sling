precision highp float;

in vec2 vP;
in vec3 vColor;
in float vGlint;
in float vReach;
out vec4 outColor;

void main() {
  float r2 = dot(vP, vP);
  float edge = max(1.0 - r2 / (vReach * vReach), 0.0);
  float core = exp(-r2);
  float halo = 0.09 / (1.0 + 0.30 * r2);
  // Four thin tapering points.
  vec2 a = abs(vP);
  float points = exp(-a.x * 0.30 - a.y * a.y * 3.2) + exp(-a.y * 0.30 - a.x * a.x * 3.2);
  vec3 light = vColor * (halo + vGlint * 0.38 * points) * edge * edge;
  light += mix(vColor, vec3(max(vColor.r, max(vColor.g, vColor.b))), 0.55) * core;
  outColor = vec4(light, 1.0);
}
