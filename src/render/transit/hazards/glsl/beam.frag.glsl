// kind 0 = the beam, iParams: 1 / length. kind 1 = the area it will sweep next, iParams: 1 / length, turn sense.
#include <transit-hazard>

void main() {
  float px = fwidth(vLocal.x);
  float r = length(vLocal);
  float off = wrapAngle(atan(vLocal.y, vLocal.x) - vArc.x);
  float edge = (abs(off) - vArc.y) * r;
  float ends = max(vFrame.z - r, r - vFrame.w);
  float along = r * vParams.x;

  if (vArc.z > 0.5) {
    // 0 at the beam, 1 half a second ahead.
    float ahead = 0.5 + 0.5 * off * vParams.y / vArc.y;
    float area = inside(edge, px) * inside(ends, px);
#ifdef OVERLAY
    float lead = stroke((1.0 - ahead) * 2.0 * vArc.y * r, 2.0, px) * dashes(r / 7.0, 0.55);
    float tip = stroke(r - vFrame.w, 2.0, px) * area;
    float stripes = hatch(vLocal, 5.0, 0.3, px) * area * (1.0 - ahead) * (1.0 - ahead);
    float a = max(0.55 * max(lead * inside(ends, px), tip), 0.3 * stripes * clearShip());
    outColor = warning(uHazard, a, 0.22 * area * (1.0 - ahead));
#else
    outColor = vec4(uHazard * 0.10 * area * pow(1.0 - ahead, 2.0), 0.0);
#endif
    return;
  }

#ifdef OVERLAY
  float border = stroke(edge, 2.4, px) * inside(ends, px);
  float caps = stroke(ends, 2.4, px) * inside(edge, px);
  float a = max(border, caps);
  outColor = vec4(mix(uHazard, vec3(1.0), 0.15) * 1.25 * a, a);
#else
  float core = inside(edge, px) * inside(ends, px);
  float s = off / vArc.y;
  float across = clamp(abs(s), 0.0, 1.0);
  // Bright clumps race outward past long fine threads of light.
  float run = r * 0.04 - uSimTime * 2.6;
  float knots = smoothstep(0.3, 0.95, snoise(vec2(run, vArc.w)) * 0.5 + 0.5);
  float threads = ridgedFbm(vec2(run * 0.5, s * 2.6 + vArc.w), OCTAVES(3));
  float spine = exp(-s * s * 9.0);
  float body = 0.22 + 0.55 * threads * threads * (1.0 - 0.5 * across);
  body += spine * (0.8 + mix(1.7, 0.7, uCalm) * knots);
  float strength = mix(1.7, 0.8, sqrt(along));
  vec3 cool = vec3(0.10, 0.30, 1.15);
  vec3 light = mix(cool, vec3(0.35, 0.72, 1.25), clamp(body, 0.0, 1.0));
  light = mix(light, vec3(1.0, 1.0, 1.1), smoothstep(1.1, 2.3, body)) * (body * strength * core);
  // Soft light around the hard core, gone before the slice ends. Kept dim: it is not dangerous.
  float past = clamp(max(edge, 0.0) / 8.0, 0.0, 1.0);
  float tail = 1.0 - smoothstep(0.85, 1.0, along);
  light += cool * 0.22 * pow(1.0 - past, 3.0) * (1.0 - core) * tail * smoothstep(0.0, vFrame.z, r);
  outColor = vec4(light, 0.5 * core);
#endif
}
