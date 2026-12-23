#include <transit-hazard>

void main() {
  float px = fwidth(vLocal.x);
  float r = length(vLocal);
  float off = wrapAngle(atan(vLocal.y, vLocal.x) - vArc.x);
  float edge = (abs(off) - vArc.y) * r;
  float ends = max(vFrame.z - r, r - vFrame.w);
  float along = clamp((r - vFrame.z) / (vFrame.w - vFrame.z), 0.0, 1.0);
  float across = clamp(abs(off) / vArc.y, 0.0, 1.0);
  float area = inside(edge, px) * inside(ends, px);
#ifdef OVERLAY
  float border = max(stroke(edge, 2.2, px) * inside(ends, px), stroke(ends, 2.2, px) * inside(edge, px));
  float rim = area * smoothstep(-5.0, 0.0, edge) * hatch(vLocal, 4.0, 0.4, px);
  float hot = max(border, 0.45 * rim * clearShip());
  // Green arrows down the middle: this current also carries you.
  float lateral = abs(off) * r;
  float size = clamp(0.3 * vArc.y * r, 1.6, 5.0);
  float flow = (r + lateral * 0.9 - uSimTime * 34.0) / 22.0;
  float arrow = area * inside(lateral - size, px) * inside(abs(fract(flow) - 0.5) * 22.0 - 0.9, px);
  arrow *= 0.85 * smoothstep(0.0, 0.05, along) * (1.0 - smoothstep(0.8, 1.0, along)) * clearShip();
  float a = max(hot, arrow);
  outColor = vec4(mix(uHazard, uGain * 1.2, step(hot, arrow)) * a, a);
#else
  float run = r * 0.03 - uSimTime * 1.5;
  float s = off / vArc.y;
  float knots = smoothstep(0.45, 0.95, 0.5 + 0.5 * snoise(vec2(run, vArc.w)));
  float strands = ridgedFbm(vec2(run * 1.4, s * 1.5 + vArc.w + 0.35 * sin(run * 2.0)), OCTAVES(4));
  float spine = exp(-s * s * 7.0);
  float light = area * (0.16 + 0.95 * strands * strands * (1.0 - 0.6 * across) + spine * (0.5 + mix(1.3, 0.6, uCalm) * knots));
  light *= mix(1.6, 0.5, sqrt(along));
  float halo = 0.2 * exp(-max(edge, 0.0) / 3.0) * (1.0 - area) * (1.0 - along) * step(vFrame.z, r);
  vec3 color = mix(vec3(0.42, 0.16, 1.0), vec3(0.45, 0.62, 1.15), clamp(light * 0.8, 0.0, 1.0));
  color = mix(color, vec3(0.95, 0.97, 1.1), smoothstep(1.2, 2.4, light));
  outColor = vec4(color * (light * 1.3 + halo), 0.25 * area);
#endif
}
