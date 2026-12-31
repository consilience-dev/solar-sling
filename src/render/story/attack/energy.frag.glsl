// The enemy's energy where it shows: the lamps in the channel of its ring, the conduits in its stem, and the embers in its rear vents.
// Each place works out its own shape and softens it to the size of a dot of the picture, so that small lights do not flicker.
in vec3 vPlace; uniform float uT, uCharge; uniform vec4 uLens; uniform vec3 uLamp; out vec4 outColor;
void main() {
  float r = length(vPlace.xy), hot = smoothstep(0.35, 0.9, uCharge); vec3 red = mix(vec3(1.0), vec3(1.4, 0.35, 0.4), hot); float light = 0.0; vec3 tint = uLamp;
  if (vPlace.z < -100.0) { // The rear.
    light = 0.035 + 0.02 * sin(uT * 0.9 + vPlace.y * 0.3); tint = vec3(7.0, 1.6, 0.25);
  } else if (r > 150.0 && abs(vPlace.x) > 6.0) { // The ring: uLens has how far the lamps are apart, in radians, half their length and half their width, and the ring's radius.
    float a = abs(atan(vPlace.x, vPlace.y)), n = floor(a / uLens.x); vec2 p = vec2((fract(a / uLens.x) - 0.5) * uLens.x * uLens.w, abs(vPlace.z) > uLens.z * 3.0 ? 0.0 : vPlace.z);
    vec2 q = abs(p) - uLens.yz + 0.4; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.4, w = max(length(fwidth(vPlace)) * 0.7, 1e-4);
    float shape = smoothstep(w, -w, d) * min(1.0, 2.0 * uLens.z / w), core = exp(-pow(p.y / (uLens.z * 0.42), 2.0)) * smoothstep(uLens.y, uLens.y * 0.5, abs(p.x));
    float mean = 4.0 * uLens.y * uLens.z / (uLens.x * uLens.w * uLens.z * 3.0), fine = smoothstep(uLens.y * 0.8, uLens.y * 2.0, w);
    float pulse = pow(0.5 + 0.5 * sin(a * 5.0 + uT * (2.0 + 7.0 * uCharge)), 3.0);
    light = mix(shape * mix(0.45 + 0.75 * core, 0.75, smoothstep(0.2, 1.0, w)), mean * 0.75, fine) * (0.62 + 0.35 * pulse + max(uCharge, 0.0) * (0.4 + 1.8 * pulse)) + 0.008;
    tint = mix(uLamp * vec3(1.0, 0.72, 0.6), uLamp * vec3(1.05, 1.1, 1.5), core * (1.0 - fine));
  } else { // The stem: slow waves run down to the ball, faster as it charges.
    float wave = pow(0.5 + 0.5 * sin(vPlace.y * 0.16 + uT * (1.6 + 9.0 * max(uCharge, 0.0))), 4.0);
    light = 0.10 + 0.26 * wave + max(uCharge, 0.0) * (0.25 + 1.4 * wave); tint = uLamp * vec3(1.0, 0.6, 0.45);
  }
  outColor = vec4(tint * red * light * lit(vPlace) * glows(vPlace, RUN_LAMPS), 1.0);
}
