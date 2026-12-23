// Danger and influence rings around a body.
// kind 0 = heat, iParams: surface radius, rate.
// kind 1 = spin, iParams: anchor minRadius, sense.
// kind 2 = no way back (inside the ISCO), iParams: anchor minRadius, spiral sense.
#include <transit-hazard>

const vec3 SPIN = vec3(0.50, 0.38, 1.0);

void main() {
  float px = fwidth(vLocal.x);
  float r = max(length(vLocal), 1e-3);
  float angle = atan(vLocal.y, vLocal.x);
  float outer = vFrame.w;
  float area = inside(r - outer, px) * inside(vFrame.z - r, px);
  float share = clamp((outer - r) / max(outer - vParams.x, 1e-3), 0.0, 1.0);
  float near = exp(-shipDistance() * shipDistance() / 260.0);

  if (vArc.z < 0.5) {
    float shimmer = snoise(vec3(vLocal / r * 7.0, uSimTime * 0.9 - r * 0.05));
#ifdef OVERLAY
    float rim = stroke(r - outer, 2.2 + 1.4 * near, px) * (0.72 + 0.28 * shimmer);
    rim *= mix(0.3, 1.0, smoothstep(2.5, 5.0, shipDistance())); // lets the saucer show
    float teeth = floor(TAU * outer / 4.0 + 0.5);
    float depth = (outer - r) / 3.2;
    float ticks = area * step(depth, 1.0) * dashes(angle / TAU * teeth, 0.34) * (1.0 - depth);
    float a = max(rim * mix(0.8, 1.0, near), ticks * mix(0.5, 0.95, near) * clearShip());
    outColor = vec4(uHazard * mix(1.0, 1.5, near) * a, a);
#else
    // Hot air: wavering tongues, thicker toward the surface.
    vec2 q = vLocal / r * (2.2 + r * 0.09);
    float haze = fbm(domainWarp(vec3(q, r * 0.06 - uSimTime * 0.55), 0.5, 2), OCTAVES(3));
    float glow = area * (0.10 + 0.75 * share * share) * (0.35 + 1.3 * haze * haze * 2.0);
    glow += 0.35 * area * exp(-(outer - r) / 2.0);
    glow *= 1.0 + 0.9 * near;
    vec3 color = mix(vec3(1.0, 0.16, 0.04), vec3(1.0, 0.45, 0.12), share);
    outColor = vec4(color * glow * 0.85, 0.12 * area * share);
#endif
    return;
  }

  if (vArc.z < 1.5) {
    float sense = vParams.y;
    // Streaks in lanes, each a comet whose head leads the way the hole turns. Inner lanes run faster.
    float lanes = 9.0;
    float x = share * lanes;
    float lane = floor(x);
    float h = hash11(lane + vArc.w);
    float count = 2.0 + floor(h * 2.0);
    float speed = mix(0.10, 0.42, lane / lanes);
    float phase = fract(sense * angle / TAU * count - uSimTime * speed + h * 7.0);
    float tail = pow(phase, 3.0);
    tail *= 1.0 - smoothstep(0.985, 1.0, phase);
    float across = abs(fract(x) - 0.5) * (outer - vParams.x) / lanes;
#ifdef OVERLAY
    float rim = stroke(r - outer, 1.6, px) * dashes(sense * angle / TAU * 48.0 - uSimTime * 0.8, 0.5);
    float a = 0.5 * rim;
    outColor = vec4(mix(SPIN, vec3(1.0), 0.35) * a, a);
#else
    float width = mix(0.10, 0.34, tail);
    float streak = exp(-across * across / (width * width)) * tail;
    float veil = 0.10 * share * (0.5 + 0.5 * snoise(vec3(rotate2(-sense * (uSimTime * 0.25 + 3.0 * share)) * vLocal * 0.09, vArc.w)));
    float edge = 1.0 - smoothstep(0.93, 1.0, r / outer);
    outColor = vec4(mix(SPIN, vec3(0.85, 0.9, 1.1), tail * tail) * area * edge * (streak * (0.6 + 1.6 * share) + veil), 0.0);
#endif
    return;
  }

  // Claws wind inward and slide toward the horizon, thin at the rim and heavy near the end.
  float arms = 9.0;
  float wind = 9.0;
  float turns = (vParams.y * angle * arms + wind * log(max(r, 1e-3))) / TAU + uSimTime * 0.7;
  float slope = length(vec2(arms, wind)) / (TAU * r);
  float stripe = abs(fract(turns) - 0.5);
#ifdef OVERLAY
  float claw = mix(0.03, 0.17, share) * (0.75 + 0.25 * sin(16.0 * log(max(r, 1e-3)) + uSimTime * 5.0));
  float lines = area * (1.0 - smoothstep(-0.7, 0.7, (stripe - claw) / (slope * px)));
  float rim = stroke(r - outer, 2.6, px);
  float a = max(rim, lines * mix(0.35, 0.8, share) * clearShip());
  outColor = warning(uLoss * mix(1.0, 1.25, rim), a, 0.25 * area * share);
#else
  float glow = area * (0.10 + 0.7 * share * share + 0.5 * exp(-(outer - r) / 1.5));
  glow *= 0.55 + 0.9 * exp(-stripe * stripe * 22.0);
  outColor = vec4(vec3(1.0, 0.03, 0.10) * glow, 0.4 * area * share);
#endif
}
