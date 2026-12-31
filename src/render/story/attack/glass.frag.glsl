// A star's fire that is held against its will. The eye's ray gathers it from the front to the back: threads of fire that tear at one
// another, veils of black smoke that hide it and part again, a small white heart that is never quite round, and lightning that jumps
// from the heart to the wall that holds it.
in vec3 vAt; in vec3 vFrom; uniform float uT, uCharge; uniform vec3 uSun; uniform mat4 modelMatrix; out vec4 outColor;
const int STEPS = 28; const int BOLTS = 5;
mat2 turned(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float once(float k) { return fract(sin(k * 91.7) * 4375.5); }
vec3 aim(float k) { float z = 2.0 * once(k) - 1.0, a = 6.2832 * once(k + 0.37); return vec3(sqrt(1.0 - z * z) * vec2(cos(a), sin(a)), z); }
// Turned about the middle, faster near it, so that it winds itself up.
vec3 wound(vec3 p, float far, float clock) { p.xz *= turned(clock * 0.55 + 1.9 * (1.0 - far)); p.xy *= turned(clock * 0.21 - 1.3 * (1.0 - far)); return p; }
void main() {
  vec3 n = normalize(vAt), to = normalize(vAt - vFrom); float mu = clamp(-dot(n, to), 0.0, 1.0);
  float hot = clamp(uCharge, 0.0, 1.0), alive = clamp(1.0 + 3.0 * min(uCharge, 0.0), 0.0, 1.0), clock = uT;
  vec3 in1 = refract(to, n, 1.0 / 1.06); float across = -2.0 * dot(in1, n), each = across / float(STEPS);
  float beat = 1.0 + 0.10 * sin(clock * 2.6) + 0.06 * sin(clock * 7.1), size = (0.05 + 0.32 * hot * hot) * beat;
  vec3 c = vec3(0.0); float left = 1.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = n + in1 * each * (float(i) + 0.5); float far = length(p);
    vec3 q = wound(p, far, clock); vec3 up = q / max(far, 0.05);
    vec3 s = q * 1.7 - up * clock * 0.24;
    vec3 bend = vec3(n1(s + vec3(0.0, clock * 0.33, 0.0)), n1(s + 5.3 - clock * 0.19), n1(s * 1.2 + 11.0));
    float big = n1(s * 1.25 + 1.7 * bend), fine = n1(s * 3.1 + 2.4 * bend - up * clock * 0.5), dust = n1(s * 7.0 + 3.0 * bend);
    float thread = pow(clamp(1.0 - abs(big) * 1.25, 0.0, 1.0), 10.0) + 2.0 * pow(clamp(1.0 - abs(fine) * 1.35, 0.0, 1.0), 18.0) * smoothstep(-0.5, 0.4, big);
    // Smoke: thick toward the wall, and torn where the fire breaks through.
    float smoke = smoothstep(-0.12, 0.38, bend.x + 0.55 * fine + 0.25 * dust) * smoothstep(0.22, 0.75, far);
    float r = far * (1.0 + 0.45 * bend.y + 0.22 * fine), heart = exp(-r * r / (size * size));
    float near1 = exp(-far * far / (0.040 + 0.27 * hot)), wall = smoothstep(1.0, 0.86, far);
    vec3 light = mix(vec3(0.66, 0.012, 0.001), vec3(1.0, 0.095, 0.006), clamp(1.25 * near1 + 0.35 * thread, 0.0, 1.0)) * thread * (1.15 + 2.6 * near1) * wall
      + vec3(1.0, 0.075, 0.008) * near1 * 0.12 + vec3(0.34, 0.008, 0.001) * 0.10 + vec3(1.0, 0.66, 0.34) * heart * 30.0;
    c += left * light * (1.0 - 0.93 * smoke) * each;
    left *= exp(-each * (0.45 + 9.0 * smoke));
  }
  // Lightning. Each bolt lives for a moment, and finds another way each time.
  for (int i = 0; i < BOLTS; i++) {
    float k = float(i) * 3.7, rate = 1.6 + 1.3 * once(k + 0.2), turn = floor(clock * rate + k), age = fract(clock * rate + k);
    vec3 d = aim(turn * 1.37 + k * 5.1);
    // Where the ray comes closest to it.
    float live = pow(1.0 - age, 2.0) * step(0.42 - 0.3 * hot, once(turn + k)) * (0.65 + 0.35 * once(floor(clock * 31.0) + k));
    if (live < 0.01) continue;
    float dt = dot(d, in1), bottom = max(1.0 - dt * dt, 0.02), along = 0.5, deep = 0.0; vec3 off = vec3(0.0), miss = vec3(0.0);
    // It is crooked, so the closest place is looked for again from where it really runs.
    for (int j = 0; j < 3; j++) {
      vec3 w = n - off; along = clamp((dot(d, w) - dt * dot(in1, w)) / bottom, 0.05, 1.0); deep = clamp(dot(d * along - w, in1), 0.0, across);
      float rough = along * (1.12 - along) * 0.62; vec3 seed = vec3(turn * 7.3, k, floor(age * 4.0) * 0.4), s = vec3(along * 3.6) + seed, f = vec3(along * 12.0) + seed;
      off = rough * (vec3(n1(s), n1(s + 20.0), n1(s + 40.0)) + 0.20 * vec3(n1(f), n1(f + 9.0), n1(f + 31.0)));
      miss = n + in1 * deep - d * along - off;
    }
    miss -= in1 * dot(miss, in1); float l = length(miss), thin = 0.007 + 0.006 * (1.0 - along);
    float veil = mix(1.0, left, smoothstep(0.0, across + 0.01, deep) * 0.75);
    c += live * veil * (vec3(1.0, 0.62, 0.36) * 3.2 * exp(-l * l / (thin * thin)) + vec3(1.0, 0.11, 0.012) * 0.34 * exp(-l / 0.045));
    // Where it strikes the wall, the wall glows.
    float hit = length(n - d); c += live * vec3(1.0, 0.24, 0.05) * 0.9 * exp(-hit * hit / 0.006) * step(0.0, dot(d, -to));
  }
  c *= (0.85 + 4.6 * hot * hot * hot) * (0.03 + 0.97 * alive * alive);
  // The wall: a thin skin of force that crawls. No glint, for it is no glass.
  float edge = pow(1.0 - mu, 3.0), crawl = pow(clamp(1.0 - abs(n1(n * 5.0 + vec3(0.0, clock * 0.4, 0.0)) + 0.6 * n1(n * 13.0 - clock * 0.3)), 0.0, 1.0), 10.0);
  c += vec3(1.0, 0.09, 0.012) * (0.16 * edge + 0.035 * crawl * (0.3 + edge)) * (0.05 + 0.95 * alive) * (1.0 + 2.0 * hot);
  outColor = vec4(c, 1.0);
}
