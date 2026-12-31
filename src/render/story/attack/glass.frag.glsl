// Thick amber glass with a fire in it. The eye's ray bends into the glass and gathers fire on its way through.
in vec3 vAt; in vec3 vFrom; uniform float uT, uCharge; uniform vec3 uSun; uniform mat4 modelMatrix; out vec4 outColor;
const int STEPS = 14;
float fire(vec3 p, float grown) {
  float far = length(p); vec3 q = p * 2.6 + vec3(0.0, -uT * 0.35, uT * 0.12);
  float curl = n1(q + 1.2 * vec3(n1(q * 0.8 + 7.0), n1(q * 0.8 + 3.0), n1(q * 0.8))) * 0.65 + n1(q * 2.7) * 0.35;
  float core = length(p - vec3(0.12, -0.10, 0.0)), veins = pow(clamp(0.5 + 1.1 * curl, 0.0, 1.0), 3.0);
  return exp(-core * core / (0.05 + 0.35 * grown)) * 2.2 + (0.05 + 2.4 * veins * (1.0 + grown)) * smoothstep(1.0, 0.45, far);
}
void main() {
  vec3 n = normalize(vAt), to = normalize(vAt - vFrom); float mu = clamp(-dot(n, to), 0.0, 1.0);
  float hot = clamp(uCharge, 0.0, 1.0), alive = clamp(1.0 + 3.0 * min(uCharge, 0.0), 0.0, 1.0);
  vec3 in1 = refract(to, n, 1.0 / 1.35); float across = -2.0 * dot(in1, n), each = across / float(STEPS), sum = 0.0;
  for (int i = 0; i < STEPS; i++) sum += fire(n + in1 * each * (float(i) + 0.5), hot) * each;
  // Thin fire is deep amber, thick fire is yellow and then white. As it charges it turns to the red of the beam.
  vec3 thin1 = mix(vec3(1.0, 0.24, 0.035), vec3(1.0, 0.07, 0.015), smoothstep(0.35, 0.9, hot)), thick1 = mix(vec3(1.0, 0.62, 0.20), vec3(1.0, 0.42, 0.22), hot);
  vec3 c = mix(thin1, thick1, smoothstep(1.0, 3.0, sum)) * (0.07 * sum + 0.16 * pow(sum, 3.0)) * (0.8 + 3.2 * hot * hot) * (0.04 + 0.96 * alive);
  c *= 0.35 + 0.65 * smoothstep(0.0, 0.55, mu);
  // The skin of the glass: the star in it, a dark edge, a thin bright line of sky.
  vec3 sun = normalize(transpose(mat3(modelMatrix)) * uSun); float fresnel = 0.04 + 0.96 * pow(1.0 - mu, 5.0);
  vec3 off = reflect(to, n); float glint = max(0.0, dot(off, sun));
  c += vec3(1.0, 0.93, 0.82) * (18.0 * pow(glint, 900.0) + 0.5 * pow(glint, 40.0)) * step(0.0, dot(n, sun)) + fresnel * vec3(0.05, 0.07, 0.11) * (1.0 + max(0.0, -off.y));
  outColor = vec4(c, 1.0);
}
