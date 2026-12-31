// The enemy's energy where it shows. vMark: how far across its ribbon a place lies, and what it is: 0 lamps of the ring (0.12: those that run along its body), 0.5 the
// conduits of the stem, 1 the deep of the rear. Lamps are softened to the size of a dot of the picture, so that they do not flicker.
in vec3 vPlace; in vec3 vMark; uniform float uT, uCharge; uniform vec4 uLens; uniform vec3 uLamp; out vec4 outColor;
float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
void main() {
  float hot = smoothstep(0.35, 0.9, uCharge), light = 0.0; vec3 red = mix(vec3(1.0), vec3(1.4, 0.35, 0.4), hot), tint = uLamp;
  if (vMark.y > 0.75) {
    light = (0.15 + 0.06 * sin(uT * 0.9 + vPlace.y * 0.3)) * smoothstep(0.0, 0.5, vMark.x) * smoothstep(1.0, 0.5, vMark.x) * (0.55 + 0.45 * sin(vPlace.y * 0.55 + vPlace.x * 0.7)); tint = vec3(7.0, 1.3, 0.18);
  } else if (vMark.y < 0.25) { // Lamps in short uneven groups, with dark between them. uLens: how far apart in radians, half as long, half as wide, the ring's radius.
    float a = vMark.y > 0.06 ? (vPlace.z + 400.0) / uLens.w : abs(atan(vPlace.x, vPlace.y)), n = floor(a / uLens.x), side = sign(vPlace.x) * 3.0 + sign(vPlace.z), group = floor(n / 11.0), dice = h1(group + side * 31.0);
    float on = step(0.30, dice) * step(mod(n, 11.0), 1.0 + 9.0 * h1(group * 3.1 + side)) * (0.15 + 1.1 * h1(n * 1.7 + side));
    vec2 p = vec2((fract(a / uLens.x) - 0.5) * uLens.x * uLens.w, (vMark.x - 0.5) * 2.4), q = abs(p) - uLens.yz; float d = max(q.x, q.y), w = max(length(fwidth(vPlace)) * 0.7, 1e-4);
    float shape = smoothstep(w, -w, d) * min(1.0, 2.0 * uLens.z / w), fine = smoothstep(uLens.y * 0.8, uLens.y * 2.4, w), mean = 0.42;
    float pulse = pow(0.5 + 0.5 * sin(a * 5.0 + uT * (2.0 + 7.0 * uCharge)), 3.0);
    light = mix(shape, mean, fine) * on * (0.75 + 0.35 * pulse + max(uCharge, 0.0) * (0.4 + 1.8 * pulse));
    if (light < 0.004) discard;
    tint = uLamp * vec3(1.15, 0.85, 0.7);
  } else { // Slow waves run down to the ball, faster as it charges.
    float wave = pow(0.5 + 0.5 * sin(vPlace.y * 0.16 + uT * (1.6 + 9.0 * max(uCharge, 0.0))), 4.0);
    light = (0.10 + 0.26 * wave + max(uCharge, 0.0) * (0.25 + 1.4 * wave)) * (1.0 - pow(abs(vMark.x * 2.0 - 1.0), 3.0)); tint = uLamp * vec3(1.0, 0.6, 0.45);
  }
  outColor = vec4(tint * red * light * lit(vPlace) * glows(vPlace, RUN_LAMPS), 1.0);
}
