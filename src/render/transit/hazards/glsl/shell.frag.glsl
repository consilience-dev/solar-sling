// iParams: front radius, thickness, fade (1 = dangerous, below 1 = dissolving past its range).
#include <transit-hazard>

void main() {
  float px = fwidth(vLocal.x);
  float r = length(vLocal);
  vec2 dir = vLocal / max(r, 1e-3);
  float d = r - vParams.x;
  float halfThick = 0.5 * vParams.y;
  float fade = vParams.z;
  float band = inside(abs(d) - halfThick, px);
#ifdef OVERLAY
  float live = step(0.999, fade);
  float rims = stroke(abs(d) - halfThick, 2.2, px);
  // Stripes lean outward from the middle line, like arrows pointing the way it pushes.
  // Their number doubles as the ring grows, and the new ones fade in.
  float octave = log2(max(vParams.x, 8.0) / 8.0);
  float turns = atan(vLocal.y, vLocal.x) / TAU * 6.0 * exp2(floor(octave));
  float marks = mix(dashes(turns, 0.3), dashes(2.0 * turns, 0.3), smoothstep(0.0, 1.0, fract(octave)));
  float stripes = band * marks * smoothstep(-halfThick, halfThick, d);
  float a = live * max(rims, 0.4 * stripes * clearShip());
  outColor = vec4(uHazard * mix(1.0, 1.2, rims) * a, a);
#else
  // Filaments drift with the shell: sample along the ring direction, not in fixed space.
  vec2 q = dir * (6.0 + 0.02 * vParams.x) + vArc.w;
  float strands = ridgedFbm(domainWarp(vec3(q, d * 0.11), 0.35, 2), OCTAVES(4));
  float mist = fbm(vec3(q * 1.7, d * 0.07 + uSimTime * 0.05), OCTAVES(3));
  float x = d / halfThick;
  float behind = exp(-max(-d - halfThick, 0.0) / 14.0) * step(d, halfThick);
  float glow = band * (0.35 + 1.9 * strands * strands) * (0.6 + 0.8 * smoothstep(-1.0, 0.9, x));
  glow += (1.0 - band) * behind * strands * strands * mist * 1.6;
  glow += 0.35 * exp(-max(d - halfThick, 0.0) / 2.2) * step(halfThick, d);
  // Oxygen teal on the inside, hydrogen rose and gold on the leading edge.
  vec3 inner = vec3(0.04, 0.58, 0.80);
  vec3 outer = vec3(1.0, 0.13, 0.30);
  vec3 color = mix(inner, outer, smoothstep(-1.3, 0.5, x + 1.2 * (mist - 0.5)));
  color = mix(color, vec3(1.0, 0.70, 0.36), smoothstep(1.2, 2.8, glow));
  outColor = vec4(color * glow * 1.1 * fade, 0.45 * band * fade);
#endif
}
