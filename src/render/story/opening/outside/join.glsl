// The soft picture, and over it what strong light does in the glass of a wide-screen lens: a thin line to both sides, and for
// the sun a few faint ghosts on the far side of the middle. Each comes from a light that is really there.
uniform sampler2D tSharp, tDepth; uniform vec4 uFlare[3]; uniform vec3 uTint[3]; uniform float uRed, uAspect;
in vec2 vUv; out vec4 outColor;
float open1(vec2 at) { float n = 0.0; for (int i = 0; i < 9; i++) n += step(0.99999, textureLod(tDepth, at + vec2(i % 3 - 1, i / 3 - 1) * vec2(0.0035, 0.008), 0.0).r); return n / 9.0; }
void main() {
  vec2 out1 = vUv - 0.5; float edge = dot(out1, out1);
  // Toward its edges a real lens parts the colours by a hair.
  vec3 c = vec3(textureLod(tSharp, 0.5 + out1 * (1.0 + uRed * edge), 0.0).r, textureLod(tSharp, vUv, 0.0).g, textureLod(tSharp, 0.5 + out1 * (1.0 - uRed * edge), 0.0).b);
  for (int i = 0; i < 3; i++) {
    vec4 f = uFlare[i]; if (f.z <= 0.0) continue;
    // `w` above zero: it is as far as the sky, so whatever stands before it hides it.
    float on = f.z * (f.w > 0.0 ? open1(f.xy) : 1.0); vec2 q = (vUv - f.xy) * vec2(uAspect, 1.0); float x = abs(q.x), y = abs(q.y);
    float line = exp(-y / (0.0016 + 0.0012 * exp(-x * 3.0))) * (0.75 * exp(-x * 2.6) + 0.25 * exp(-x * 0.9)) + 0.10 * exp(-y / 0.012) * exp(-x * 4.5);
    c += uTint[i] * line * on;
    if (f.w > 0.0) for (int j = 0; j < 5; j++) {
      float k = float[](-0.35, -0.62, -1.05, 0.42, -1.5)[j], size = float[](0.035, 0.016, 0.075, 0.022, 0.13)[j];
      vec2 p = (out1 - (f.xy - 0.5) * k) * vec2(uAspect * 1.3, 1.0); float r = length(p) / size;
      c += on * smoothstep(1.0, 0.86, r) * (0.35 + 0.65 * r * r) * 0.012 * vec3[](vec3(0.5, 0.8, 1.0), vec3(1.0, 0.6, 0.3), vec3(0.35, 0.7, 1.0), vec3(1.0, 0.8, 0.5), vec3(0.4, 0.5, 1.0))[j];
    }
  }
  outColor = vec4(c, 1.0);
}
