uniform vec3 uColor;
uniform vec3 uWarm;
in vec2 vP;
in float vLight;
flat in float vPhase;
flat in vec2 vKind; // 1 for a comet, warmth
out vec4 outColor;

void main() {
  float ends = 1.0 - vP.x * vP.x;
  ends *= ends;
  // A comet has its light at the front, so that even a still picture shows which way the gas goes.
  float along = 0.5 + 0.5 * vP.x;
  ends = mix(ends, 1.6 * along * along * smoothstep(1.0, 0.8, vP.x), vKind.x);
  // The wisp narrows toward its ends, and frays into a few filaments.
  float y = vP.y / (0.35 + 0.65 * ends);
  float body = exp(-4.5 * y * y) * smoothstep(1.0, 0.6, abs(vP.y));
  float sway = 0.9 * sin(vP.x * 2.3 + vPhase) + 0.35 * sin(vP.x * 5.9 + 2.0 * vPhase);
  float threads = pow(0.5 + 0.5 * sin(y * 6.5 + 2.2 * sway + vPhase), 3.0);
  float fine = pow(0.5 + 0.5 * sin(y * 15.0 - 3.1 * sway), 4.0);
  vec3 color = mix(uColor, uWarm, vKind.y);
  float light = vLight * ends * body * (0.22 + threads + 0.5 * fine);
#ifdef COVER
  outColor = vec4(color, min(light, 0.9));
#else
  outColor = vec4(color * light, 1.0);
#endif
}
