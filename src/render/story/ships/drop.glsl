Skin skin(vec3 p, vec3 n) {
  Skin s = Skin(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, vec3(0.0));
  float q = abs(p.x), y = p.y, z = p.z; vec4 c = curve(y);
  s.glass = smin3(smin3(z - c.x, c.y - z, 0.06), (y + 0.85 + (z - 0.7) * 0.5) * 0.9, 0.06);
  float below = c.z - z; s.belly = fill(-below); s.stripe = fill(abs(below + 0.13) - 0.05);
  float l0 = y - (1.75 + (z - 0.7) * -0.35), l1 = y + 2.45, l2 = y + 3.2, l3 = y + 4.1;
  cutLine(s, l0); cutLine(s, l1); cutLine(s, l2); cutLine(s, l3); part(s, l1, 0.05); part(s, l2, -0.07); part(s, l3, 0.05); part(s, l0, 0.03);
  float side = step(0.35, abs(n.x)), up = step(0.55, n.z), down = step(0.55, -n.z);
  // The door, and a line round the ship under the stripe.
  float door = pane(vec2(y, z), vec2(-1.62, 0.3), vec2(0.43, 0.75), 0.28); if (side > 0.0 && q > 0.6) { cutLine(s, door); part(s, door, -0.06); }
  if (side > 0.0 && q > 0.6) { float grip = pane(vec2(y, z), vec2(-1.32, 0.28), vec2(0.028, 0.10), 0.028); s.dark = max(s.dark, fill(grip)); }
  // The roof: two long seams, a hatch, and on each engine a cover over a row of cooling slots.
  if (up > 0.0 && y < 0.6) { if (y > -4.1) cutLine(s, q - 0.45); float h = pane(p.xy, vec2(0.0, -0.35), vec2(0.30, 0.34), 0.12); cutLine(s, h); part(s, h, 0.05); }
  if (n.z > 0.35 && q > 1.05) {
    float box = pane(vec2(q, y), vec2(1.72, -3.65), vec2(0.36, 0.36), 0.10); cutLine(s, box);
    float slot = abs(fract((y + 3.65) / 0.09) - 0.5) * 0.09 - 0.020, in1 = pane(vec2(q, y), vec2(1.72, -3.65), vec2(0.30, 0.29), 0.05);
    s.dark = max(s.dark, fill(in1) * mix(fill(slot), 0.44, smoothstep(0.02, 0.06, fwidth(y))));
    cutLine(s, pane(vec2(q, y), vec2(1.55, -1.72), vec2(0.17, 0.42), 0.08));
  }
  // The roof goes on behind the glass as one black, polished band down to the tail.
  float spine = max(q - 0.45, -(y + 4.04)); if (n.z > 0.0 && z > 0.2) { s.gloss = fill(spine) * step(0.045, -s.glass) * step(y, 1.4); }
  // Below: doors of the legs, and the hold's.
  if (n.z < -0.2 && s.belly > 0.0) {
    float keel = q - 0.70 + 0.10 * max(y - 1.5, 0.0), rim2 = below - 0.10; cutLine(s, keel); cutLine(s, rim2); part(s, rim2, -0.16); part(s, keel, 0.26);
    float row = (y + 0.5 * q) / 1.15, near1 = (fract(row + 0.5) - 0.5) * 1.15; if (keel > 0.0) { cutLine(s, near1); s.tone += (fract(floor(row) * 0.37 + 0.2) - 0.5) * 0.3; }
  }
  if (down > 0.0) {
    float legs = min(pane(vec2(q, y), vec2(0.0, 3.0), vec2(0.20, 0.48), 0.08), pane(vec2(q, y), vec2(1.75, -2.85), vec2(0.24, 0.30), 0.08)); cutLine(s, legs); part(s, legs, -0.3); if (q < 0.21 && abs(y - 3.0) < 0.48) cutLine(s, q);
    float hold = pane(vec2(q, y), vec2(0.0, -2.2), vec2(0.62, 0.62), 0.12); cutLine(s, hold); part(s, hold, -0.25); s.stripe = max(s.stripe, fill(abs(hold + 0.09) - 0.022) * step(0.42, abs(y + 2.2)));
    lifter(s, vec2(q, y - 1.3), 0.42); lifter(s, vec2(q, y + 0.6), 0.42); lamp(s, vec2(q - 0.45, y - 2.2), vec2(0.022, 0.16)); lamp(s, vec2(q - 1.75, y + 3.5), vec2(0.13, 0.022));
  }
  if (side > 0.0 && q > 0.3) {
    cutLine(s, pane(vec2(y, z), vec2(0.55, -0.02), vec2(0.30, 0.13), 0.05)); cutLine(s, pane(vec2(y, z), vec2(-3.62, 0.02), vec2(0.26, 0.14), 0.05));
    for (int i = 0; i < 3; i++) puff(s, length(vec2(y - 3.62 - 0.13 * float(i), z + 0.16)), 0.034);
    for (int i = 0; i < 2; i++) puff(s, length(vec2(y + 4.42 + 0.14 * float(i), z - 0.12)), 0.038);
  }
  // A thin lamp round the nose, in the seal under the glass.
  s.light = vec3(1.0, 0.95, 0.86) * fill(abs(z - c.z - 0.23) - 0.016) * smoothstep(4.35, 4.5, y) * 5.0;
  s.light += (p.x > 0.0 ? vec3(0.1, 1.6, 0.5) : vec3(2.4, 0.12, 0.06)) * smoothstep(3.40, 3.44, q) * 2.0;
  return s;
}
