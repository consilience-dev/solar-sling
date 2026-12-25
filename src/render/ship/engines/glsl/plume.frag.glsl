// The light behind an engine, added up along the line of sight, so that it is round from every side.
in vec3 vAt;
flat in vec3 vEye;
flat in float vSeed;
uniform vec2 uSize;
out vec4 outColor;

// The steps lie too far apart for the card to choose how soft a picture it reads.
vec2 grain(vec2 at) {
  return textureLod(uGrain, at, 0.5).rg;
}

vec3 along(float t) {
  // From the hue at the mouth to that at the end, by way of a richer middle than a plain mix has.
  return mix(uNear, uFar, smoothstep(0.02, 0.6, t)) * (1.0 + 0.5 * t * (1.0 - t));
}

vec3 lightAt(vec3 p) {
  float t = p.z / uSize.y;
  float r = length(p.xy);
  float fade = (1.0 - t) * (1.0 - t);
  float start = smoothstep(0.0, 0.25, p.z);
  // The heart of it, white at the mouth.
  float heart = exp(-r * r * 9.0) * exp(-p.z * mix(0.8, 0.34, uPush)) * uFlare;
  vec3 c = mix(uNear, uHot, exp(-p.z * 0.45)) * heart * 1.3;
#if STYLE == 0
  // Silk: only a breath of light. The threads that wind through it are strips of their own (`bolts.vert.glsl`).
  float w = mix(1.0, 0.5, smoothstep(0.0, 0.4, t)) + 0.8 * t * t;
  vec2 q = p.xy / w;
  float flow = grain(vec2(q.x * 0.3 + q.y * 0.2, p.z * 0.03 - uTime * 0.8)).r;
  c += along(t) * fade * start * exp(-dot(q, q) * 2.4) * (0.12 + 0.6 * flow * flow);
#elif STYLE == 1
  // Saber: one blade with a hard white core, whose edge buzzes.
  float buzz = grain(vec2(p.z * 0.09 - uTime * 2.7, 0.3 * vSeed + uTime * 0.6)).r - 0.5;
  float w = (0.4 + 0.22 * buzz) * (1.0 - 0.55 * t) * smoothstep(1.0, 0.86, t);
  float blade = smoothstep(w + 0.1, w - 0.1, r);
  float halo = exp(-max(0.0, r - w) * 3.2) * (1.0 - t);
  c += uHot * blade * 1.25 + along(t) * halo * (0.36 + 0.3 * buzz);
#elif STYLE == 2
  // Ripples: space itself is thrown back in rings that widen as they go, round one thin thread.
  float w = 0.75 + 0.13 * p.z;
  float phase = p.z * 0.22 - uTime * 2.2;
  float ring = fract(phase + 0.06 * r) - 0.5;
  float hoop = exp(-ring * ring * 260.0) * exp(-(r - w) * (r - w) * 26.0);
  float film = exp(-ring * ring * 16.0) * exp(-r * r * 1.2 / (w * w));
  float thread = exp(-r * r * 26.0);
  float hue = 0.5 + 0.5 * sin(phase * 1.7 + atan(p.y, p.x));
  c += (mix(uNear, uFar, hue) * (hoop * 1.7 + film * 0.1) + uNear * thread * 0.6) * fade * start;
#elif STYLE == 3
  // Storm: a dark cloud with lightning inside, which strikes at another place at every beat.
  float beat = uTime * 13.0 + vSeed;
  float now = mod(floor(beat), 256.0);
  float w = 0.8 + 0.05 * p.z;
  vec2 q = p.xy / w;
  vec2 bend = (grain(vec2(p.z * 0.05 - uTime * 0.6, h1(now))).rg - 0.5) * 1.9 * min(1.0, p.z * 0.4);
  float vein = 0.035 / (dot(q - bend, q - bend) + 0.012);
  vec2 other = bend.yx * vec2(-1.2, 0.9);
  vein += 0.02 / (dot(q - other, q - other) + 0.012);
  float cloud = grain(vec2(q.x * 0.2 + 0.4 * q.y, p.z * 0.03 - uTime * 0.5)).g;
  float body = exp(-dot(q, q) * 1.4);
  c += (mix(along(t), uHot, 0.35) * vein * (1.15 - 0.8 * fract(beat)) + along(t) * cloud * cloud * 0.9) * body * fade * start;
#else
  // Aurora: a folded curtain of light with fine rays in it.
  float w = 0.8 + 0.075 * p.z;
  vec2 q = turned(vSeed * (0.6 + p.z * 0.05 + 0.3 * sin(uTime * 0.9))) * p.xy / w;
  float fold = (grain(vec2(q.x * 0.16 + 0.2 * vSeed, p.z * 0.016 - uTime * 0.42)).r - 0.5) * 2.4 * min(1.0, p.z * 0.5);
  float sheet_ = q.y - fold;
  float curtain = exp(-sheet_ * sheet_ * 60.0) + 0.3 * exp(-abs(sheet_) * 5.0) * step(0.0, sheet_);
  float rays = 0.35 + 1.5 * pow(grain(vec2(q.x * 0.9, p.z * 0.006 - uTime * 0.2)).g, 2.0);
  vec3 hue = mix(uNear, uFar, smoothstep(-0.7, 0.9, q.x + 1.4 * t - 0.5));
  c += hue * curtain * rays * exp(-q.x * q.x * 1.3) * fade * start * 1.9;
#endif
  return c;
}

void main() {
  vec3 d = normalize(vAt - vEye);
  // Where the line of sight goes into the round box and out of it.
  float a = max(dot(d.xy, d.xy), 1e-6);
  float b = dot(vEye.xy, d.xy);
  float disc = b * b - a * (dot(vEye.xy, vEye.xy) - uSize.x * uSize.x);
  if (disc <= 0.0) discard;
  disc = sqrt(disc);
  vec2 ends = (vec2(0.0, uSize.y) - vEye.z) / (abs(d.z) < 1e-5 ? 1e-5 : d.z);
  float from = max(0.0, max((-b - disc) / a, min(ends.x, ends.y)));
  float to = min((-b + disc) / a, max(ends.x, ends.y));
  if (to <= from) discard;
  float long_ = (to - from) / float(STEPS);
  // Every pixel starts at another depth, which hides the steps.
  float t = from + long_ * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    sum += lightAt(vEye + d * t);
    t += long_;
  }
  outColor = vec4(sum * long_ * (0.6 + 0.4 * uPush + 0.5 * uSurge), 0.0);
}
