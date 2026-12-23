// Half resolution. Structure tensor of the picture without its points of light: (gx.gx, gy.gy, gx.gy).
uniform sampler2D tBase;
uniform vec2 uStep; // one pixel of this pass, in uv
in vec2 vUv;
out vec4 outColor;

vec3 base(vec2 offset) { return textureLod(tBase, vUv + offset, 0.0).rgb; }

void main() {
  vec2 s = uStep;
  vec3 nw = base(vec2(-s.x, s.y));
  vec3 ne = base(s);
  vec3 sw = base(-s);
  vec3 se = base(vec2(s.x, -s.y));
  vec3 gx = 0.25 * (ne + 2.0 * base(vec2(s.x, 0.0)) + se - nw - 2.0 * base(vec2(-s.x, 0.0)) - sw);
  vec3 gy = 0.25 * (nw + 2.0 * base(vec2(0.0, s.y)) + ne - sw - 2.0 * base(vec2(0.0, -s.y)) - se);
  outColor = vec4(dot(gx, gx), dot(gy, gy), dot(gx, gy), 1.0);
}
