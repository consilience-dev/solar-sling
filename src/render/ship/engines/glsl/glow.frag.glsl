in vec2 vP;
flat in vec2 vKind;
in float vK;
out vec4 outColor;

void main() {
  float d = length(vP);
  if (d > 1.0) discard;
  float edge = (1.0 - d) * (1.0 - d);
  if (vKind.x > 0.5) {
    // Not a drawn hoop: fine shells of light, torn open in places, that thin out as they widen.
    float round_ = atan(vP.y, vP.x) / TAU;
    vec2 torn = texture(uGrain, vec2(round_ * 3.0, 0.4 * uSurge)).rg;
    float at = (d - 0.78 - 0.05 * (torn.x - 0.5)) * 16.0;
    float shells = exp(-at * at * 14.0) + 0.4 * exp(-(at - 0.9) * (at - 0.9) * 22.0) + 0.16 * exp(-at * at * 0.8) * step(at, 0.6);
    outColor = vec4(mix(uNear, uFar, torn.y) * shells * smoothstep(0.1, 0.75, torn.y) * vK * 2.4, 0.0);
    return;
  }
  // As where two blades of light are pressed together: a hot spot that never holds still, with short uneven rays.
  float beat = uTime * 21.0 + vKind.y * 5.0;
  float now = mod(floor(beat), 256.0);
  float a = atan(vP.y, vP.x) / TAU;
  float one = texture(uGrain, vec2(a * 2.0, h1(now + vKind.y))).r;
  float two = texture(uGrain, vec2(a * 2.0, h1(now + 1.0 + vKind.y))).r;
  float ray = pow(mix(one, two, smoothstep(0.0, 1.0, fract(beat))), 3.0);
  float push = 0.6 + 0.2 * uPush + 0.9 * uSurge;
  float spot = exp(-d * d * 60.0 / push);
  float soft = exp(-d * 5.5) * edge;
  float rays = ray * exp(-d * 6.5 / push) * edge;
  vec3 c = uHot * (spot * 0.25 + rays * 0.9) + uNear * (soft * 0.26 + rays * 1.3);
  outColor = vec4(c * vK * push * uFlare, 0.0);
}
