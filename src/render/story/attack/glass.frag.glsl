// Thick glass with a fire in it that never rests. The eye's ray bends into the glass and gathers fire on its way through.
in vec3 vAt; in vec3 vFrom; uniform float uT, uCharge; uniform vec3 uSun; uniform mat4 modelMatrix; out vec4 outColor;
const int STEPS = 18;
mat2 turned(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// x: the threads of the fire. y: its core.
vec2 fire(vec3 p, float hot, float clock) {
  float far = length(p); vec3 q = p;
  // It turns, faster toward the middle, and pushes outward from there.
  q.xz *= turned(clock * 0.5 + 2.2 * (1.0 - far)); q.xy *= turned(clock * 0.23 - 1.1 * (1.0 - far));
  q = q * (2.3 - 0.5 * far) - normalize(q + 1e-4) * clock * 0.22;
  vec3 bend = vec3(n1(q * 1.1 + vec3(0.0, clock * 0.31, 0.0)), n1(q * 1.1 + 5.0 - clock * 0.17), n1(q * 1.1 + 9.0));
  float a = 1.0 - abs(n1(q * 1.5 + 1.5 * bend)), b = 1.0 - abs(n1(q * 3.4 + 2.0 * bend + 3.0));
  float threads = pow(clamp(a, 0.0, 1.0), 9.0) + 0.55 * pow(clamp(b, 0.0, 1.0), 12.0), beat = 1.0 + 0.10 * sin(clock * 2.6) + 0.05 * sin(clock * 7.1);
  float core = far * (1.0 + 0.22 * bend.x) / beat;
  return vec2(threads * smoothstep(1.0, 0.72, far) * (0.35 + 0.65 * smoothstep(0.95, 0.3, far)), exp(-core * core / (0.012 + 0.16 * hot * hot)) * 4.5 + exp(-core * core / 0.10) * 0.35);
}
void main() {
  vec3 n = normalize(vAt), to = normalize(vAt - vFrom); float mu = clamp(-dot(n, to), 0.0, 1.0);
  float hot = clamp(uCharge, 0.0, 1.0), alive = clamp(1.0 + 3.0 * min(uCharge, 0.0), 0.0, 1.0);
  vec3 in1 = refract(to, n, 1.0 / 1.35); float across = -2.0 * dot(in1, n), each = across / float(STEPS); vec2 sum = vec2(0.0);
  for (int i = 0; i < STEPS; i++) sum += fire(n + in1 * each * (float(i) + 0.5), hot, uT) * each;
  // Deep red-orange where it is thin, orange in the threads, and near white only in the core.
  vec3 c = vec3(1.0, 0.04, 0.005) * (0.05 + 0.05 * across) + vec3(1.0, 0.13, 0.014) * 0.50 * sum.x + vec3(1.0, 0.30, 0.04) * 0.20 * sum.y + vec3(1.0, 0.72, 0.34) * 0.10 * sum.y * sum.y;
  c *= (0.9 + 5.0 * hot * hot * hot) * (0.03 + 0.97 * alive * alive) * (0.22 + 0.78 * smoothstep(0.0, 0.6, mu));
  // The skin of the glass: the star in it, and a thin line of sky along its edge.
  vec3 sun = normalize(transpose(mat3(modelMatrix)) * uSun); float fresnel = 0.04 + 0.96 * pow(1.0 - mu, 5.0);
  vec3 off = reflect(to, n); float glint = max(0.0, dot(off, sun));
  c += vec3(1.0, 0.93, 0.82) * (18.0 * pow(glint, 900.0) + 0.4 * pow(glint, 40.0)) * step(0.0, dot(n, sun)) + fresnel * vec3(0.05, 0.07, 0.11) * (1.0 + max(0.0, -off.y));
  outColor = vec4(c, 1.0);
}
