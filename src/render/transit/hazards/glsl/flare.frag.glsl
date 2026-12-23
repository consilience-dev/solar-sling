// kind 0 = warning, iParams: share of the warning passed, surface radius, range.
// kind 1 = front, iParams: front radius, thickness, range, fade (1 = dangerous, below 1 = burning out past its range).
#include <transit-hazard>

void main() {
  float px = fwidth(vLocal.x);
  float r = length(vLocal);
  float off = wrapAngle(atan(vLocal.y, vLocal.x) - vArc.x);
  float edge = (abs(off) - vArc.y) * r;
  float across = clamp(abs(off) / vArc.y, 0.0, 1.0);
  float wedge = inside(edge, px);
  float outline = stroke(edge, 2.0, px);

  if (vArc.z < 0.5) {
    float grown = vParams.x;
    float surface = vParams.y;
    float reach = mix(surface, vParams.z, grown);
    float span = clamp((r - surface) / (vParams.z - surface), 0.0, 1.0);
    float filled = wedge * inside(r - reach, px) * inside(surface - r, px);
    float urgency = mix(0.7, 1.0, throb(9.0));
#ifdef OVERLAY
    float limits = inside(r - vParams.z, px) * inside(surface - r, px);
    float full = max(outline * limits, stroke(r - vParams.z, 2.0, px) * wedge) * dashes(r / 7.0 + off * 4.0, 0.6);
    float stripes = hatch(vLocal, 6.0, 0.42, px) * filled * mix(0.62, 0.3, span) * clearShip();
    float tip = stroke(r - reach, 3.0, px) * wedge;
    float a = max(max(0.6 * full, stripes * urgency), max(tip, outline * filled));
    outColor = warning(uHazard * mix(1.0, 1.35, tip), a, 0.3 * filled * (1.0 - 0.6 * span));
#else
    float limb = exp(-max(r - surface, 0.0) / 5.0) * wedge * inside(surface * 0.75 - r, px);
    vec3 light = uHazard * (0.16 * filled * (1.0 - 0.6 * span) + limb * 2.6 * grown * urgency);
    outColor = vec4(light, 0.0);
#endif
    return;
  }

  float front = vParams.x;
  float halfThick = 0.5 * vParams.y;
  float fade = vParams.w;
  float d = r - front;
  float band = wedge * inside(abs(d) - halfThick, px);
#ifdef OVERLAY
  float live = step(0.999, fade);
  float rims = stroke(abs(d) - halfThick, 2.4, px) * wedge;
  float sides = outline * inside(abs(d) - halfThick, px);
  // Where the front is still going to pass.
  float ahead = inside(halfThick - d, px) * inside(r - vParams.z, px);
  float path = max(outline * ahead, stroke(r - vParams.z, 2.0, px) * wedge) * dashes(r / 7.0 + off * 4.0, 0.6);
  float soon = wedge * ahead * exp(-max(d, 0.0) / 28.0);
  float a = live * max(max(rims, sides), max(0.55 * path, 0.4 * soon * hatch(vLocal, 6.0, 0.36, px) * clearShip()));
  outColor = warning(uHazard * mix(1.0, 1.3, max(rims, sides)), a, live * 0.3 * soon);
  // Heat haze over the band keeps it the brightest thing on screen, whatever the nebula behind it.
  float x = d / halfThick;
  outColor.rgb += live * band * (1.0 - a) * mix(vec3(0.75, 0.16, 0.02), vec3(1.0, 0.62, 0.20), smoothstep(-1.0, 1.0, x)) * 0.75;
#else
  vec2 dir = vLocal / max(r, 1e-3);
  float tongues = ridgedFbm(vec2(off * 7.0 + vArc.w, r * 0.05 - uSimTime * 0.5), OCTAVES(3));
  float plasma = fbm(domainWarp(vLocal * 0.13 - dir * uSimTime * 1.5 + vArc.w, 0.6, 2), OCTAVES(3));
  // Hot front, then a ragged wake that cools as it falls behind.
  float behind = max(-d, 0.0);
  float wake = exp(-behind / 26.0) * step(d, halfThick) * inside(vMore.x - r, px);
  float side = 1.0 - smoothstep(0.75, 1.0, across);
  float heat = band * (0.7 + 2.4 * plasma * plasma + 0.8 * smoothstep(-halfThick, halfThick, d)) + wake * side * tongues * tongues * 1.5;
  heat += 0.5 * exp(-max(d - halfThick, 0.0) / 1.6) * step(halfThick, d) * side;
  vec3 color = mix(vec3(0.95, 0.10, 0.03), vec3(1.0, 0.42, 0.06), clamp(heat * 0.6, 0.0, 1.0));
  color = mix(color, vec3(1.0, 0.72, 0.30), smoothstep(1.7, 3.4, heat));
  outColor = vec4(color * heat * 1.5 * fade, 0.85 * band * fade);
#endif
}
