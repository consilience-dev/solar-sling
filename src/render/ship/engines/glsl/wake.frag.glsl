// What an engine leaves behind: fine threads of light that drift apart, change their hue and go out one by one.
in float vX;
in vec3 vRun;
in vec2 vLight;
uniform vec4 uWeave; // how far the threads stray, how thin they are, rings across, glints
out vec4 outColor;

float thread(float k, float age) {
  vec2 at = vec2(vRun.x * (0.011 + 0.004 * k) - uTime * 0.05, 0.19 * k + 0.31 * vRun.z);
  float off = (texture(uGrain, at).r - 0.5) * 2.0 * uWeave.x * (0.55 + 0.45 * smoothstep(0.0, 0.35, age));
  float thin = uWeave.y * (1.0 + 2.0 * age);
  float x = (vX - off) / thin;
  // Each goes out in pieces.
  float alive = smoothstep(age * 1.1 - 0.25, age * 1.1 + 0.1, texture(uGrain, at * 2.3 + 0.5).g);
  return exp(-x * x) * alive;
}

void main() {
  float age = clamp(vRun.y, 0.0, 1.0);
  float edge = 1.0 - vX * vX;
  // Every other one has already turned toward the far hue.
  float odd = thread(1.0, age) + 0.7 * thread(3.0, age) + 0.5 * thread(5.0, age);
  float even = 0.8 * thread(2.0, age) + 0.6 * thread(4.0, age);
  float threads = odd + even;
  float soft = exp(-vX * vX * 5.0) * edge;
  float ring = fract(vRun.x * 0.045) - 0.5;
  float hoops = exp(-ring * ring * 3500.0) * edge;
  vec2 cell = vec2(vRun.x * 0.9, vX * 4.0 + 7.0 * vRun.z);
  vec2 in_ = fract(cell) - 0.5;
  float seed = h1(dot(floor(cell), vec2(1.0, 57.0)) * 0.013);
  float glint = step(0.93, seed) * smoothstep(0.4, 0.0, length(in_)) * (0.5 + 0.5 * sin(uTime * 14.0 + seed * 900.0));
  float late = smoothstep(0.0, 0.5, age);
  vec3 hue = mix(uNear, uFar, late);
  vec3 c = (hue * odd + mix(uNear, uFar, 0.55 + 0.45 * late) * even) * 1.7;
  c += hue * (soft * 0.045 + hoops * uWeave.z + glint * uWeave.w * edge);
  c += uHot * threads * (0.1 * exp(-age * 9.0) + 0.5 * vLight.y * (1.0 - age));
  outColor = vec4(c * vLight.x * edge, 0.0);
}
