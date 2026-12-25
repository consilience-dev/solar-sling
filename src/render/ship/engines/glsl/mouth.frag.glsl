// The round mouth of an engine: a pool of plasma with threads of lightning that creep and leap over it.
in vec2 vP;
flat in float vSeed;
out vec4 outColor;

void main() {
  float d = length(vP);
  float beat = uTime * 15.0 + vSeed * 7.0;
  float jump = mod(floor(beat), 512.0);
  vec2 q = vP * 0.23 + vec2(h1(jump + vSeed), h1(jump + vSeed + 0.5)) + 0.02 * uTime;
  vec2 bend = texture(uGrain, q * 0.7).rg - 0.5;
  float a = ridge(texture(uGrain, q + bend * 0.32).r, 14.0);
  float b = ridge(texture(uGrain, q * 1.7 - bend * 0.4 + 0.37).g, 18.0);
  float flash = 0.55 + 0.9 * h1(jump + 3.0) * (1.0 - fract(beat));
  // It boils more slowly under the lightning.
  float boil = texture(uGrain, vP * 0.16 * turned(uTime * 1.3 + d * 2.0) + vSeed).r;
  float core = exp(-d * d * mix(6.0, 2.6, uPush));
  vec3 c = uNear * (0.12 + 0.8 * boil * boil + 0.7 * core * uFlare);
  c += uHot * core * (0.12 + 0.9 * uPush + 2.0 * uSurge) * uFlare;
  c += mix(uNear, uHot, 0.7) * (a + 0.7 * b) * 5.0 * flash;
  // A line of light where the pool meets the metal.
  c += uNear * 3.2 * smoothstep(0.82, 0.95, d) * uFlare;
  outColor = vec4(c * smoothstep(1.0, 0.96, d), 1.0);
}
