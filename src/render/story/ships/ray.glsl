Skin skin(vec3 p, vec3 n) {
  Skin s = Skin(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, vec3(0.0));
  float q = abs(p.x), y = p.y, z = p.z; vec4 c = curve(y); float mid = across(q).x;
  s.glass = smin3(smin3(z - c.x, c.y - z, 0.05), (y + 0.25 + (z - 0.7) * 0.9) * 0.75, 0.05);
  float below = mid - 0.1 - 0.3 * smoothstep(1.2, 3.6, y) * (1.0 - smoothstep(1.0, 2.0, q)) - z; below = max(below, min(-n.z - 0.3, (2.6 - q) * 0.5)); s.belly = fill(-below);
  s.stripe = max(fill(abs(q - 4.75 - 0.12 * (y + 4.0)) - 0.075), fill(abs(q - 4.98 - 0.12 * (y + 4.0)) - 0.02));
  float up = step(0.3, n.z), down = step(0.3, -n.z), l0 = y - (1.6 + (z - 0.7) * -0.35), fold = q - 3.0;
  cutLine(s, l0); part(s, l0, 0.03); if (y < 0.4) { cutLine(s, fold); part(s, fold, 0.05); }
  if (y < -3.3 + 0.6 && q < 2.6) { cutLine(s, y + 3.3); part(s, y + 3.3, 0.06); }
  cutLine(s, y - 3.4);
  // Flaps in the back edge of the wings, each in its own gap.
  if (q > 2.7) { float flap = (y - (-1.95 - 0.62 * (q - 3.0))) * 0.85; cutLine(s, max(flap, -(q - 3.15))); part(s, flap, -0.05); }
  if (up > 0.0) {
    if (q < 2.6 && y < -0.2 && y > -3.3) { float rim1 = pane(vec2(q, y), vec2(1.62, -1.75), vec2(0.62, 1.05), 0.35); cutLine(s, rim1); part(s, rim1, 0.05); }
    float h = pane(p.xy, vec2(0.0, -1.0), vec2(0.36, 0.42), 0.14); cutLine(s, h); part(s, h, 0.05);
    if (y < -1.42 && y > -3.3) cutLine(s, q - 0.42);
    float in1 = pane(vec2(q, y), vec2(1.62, -2.32), vec2(0.42, 0.26), 0.06), slot = abs(fract((y + 2.32) / 0.088) - 0.5) * 0.088 - 0.020;
    s.dark = max(s.dark, fill(in1) * mix(fill(slot), 0.44, smoothstep(0.02, 0.06, fwidth(y))));
  }
  // The roof goes on behind the glass as one black, polished band down to the tail.
  float spine = max(q - 0.42 - 0.10 * smoothstep(-1.4, 0.4, y) , -(y + 3.24)); if (n.z > 0.0 && z > 0.2) { s.gloss = fill(spine) * step(0.045, s.glass * -1.0 + 0.0); }
  // The way in: a door in the left and right flank, over the wing's root.
  float door = pane(vec2(y, z), vec2(-1.02, 0.72), vec2(0.38, 0.55), 0.22); if (abs(n.x) > 0.45 && q > 0.5 && q < 1.8 && z > 0.12) { cutLine(s, door); part(s, door, -0.06); }
  if (down > 0.0 && s.belly > 0.0) {
    // Plates that follow the front edge of the wing, a keel between them, the doors of the legs and the hold, and two lifters.
    float swept = y + 0.95 * max(q - 0.72, 0.0), row = (swept - 1.6) / 1.35, near1 = (fract(row + 0.5) - 0.5) * 1.35, keel = q - 0.72 + 0.10 * max(y - 1.0, 0.0);
    if (keel > 0.0) { cutLine(s, near1); s.tone += (fract(floor(row) * 0.37 + 0.2) - 0.5) * 0.34; } else s.tone -= 0.34;
    cutLine(s, keel); cutLine(s, q - 2.75); part(s, q - 2.75, -0.10);
    float rim2 = below - 0.10; cutLine(s, rim2); part(s, rim2, -0.16);
    float legs = min(pane(vec2(q, y), vec2(0.0, 2.8), vec2(0.20, 0.46), 0.08), pane(vec2(q, y), vec2(1.55, -2.15), vec2(0.24, 0.30), 0.08)); cutLine(s, legs); part(s, legs, -0.3); if (q < 0.21 && abs(y - 2.8) < 0.46) cutLine(s, q);
    float hold = pane(vec2(q, y), vec2(0.0, -1.9), vec2(0.60, 0.66), 0.12); cutLine(s, hold); part(s, hold, -0.25); s.stripe = max(s.stripe, fill(abs(hold + 0.09) - 0.022) * step(0.35, abs(q - 0.0) + 0.0) * step(0.45, abs(y + 1.9)));
    lifter(s, vec2(q - 1.66, y - 0.05), 0.46); lamp(s, vec2(q - 0.40, y - 1.35), vec2(0.022, 0.16)); lamp(s, vec2(q - 2.2, y + 2.6), vec2(0.13, 0.022));
  }
  for (int i = 0; i < 3; i++) if (n.z > 0.0 && q > 0.3 && y > 2.5) puff(s, length(vec2(y - 3.05 - 0.13 * float(i), (z - c.x + 0.16))), 0.032);
  for (int i = 0; i < 2; i++) if (up > 0.0) puff(s, length(vec2(q - 2.72, y + 2.98 + 0.14 * float(i))), 0.036);
  s.light = vec3(1.0, 0.95, 0.86) * fill(abs(z + 0.20 + 0.05 * q * q) - 0.017) * smoothstep(3.55, 3.7, y) * 5.0;
  s.light += (p.x > 0.0 ? vec3(0.1, 1.6, 0.5) : vec3(2.4, 0.12, 0.06)) * smoothstep(5.60, 5.64, q) * 2.0;
  return s;
}
