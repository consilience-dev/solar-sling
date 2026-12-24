// Sums the model of the galaxy along each line of sight. This is most of the work of a sky, and smooth, so it is done
// with fewer pixels than the painted gas that bake.frag.glsl puts on top.
#include <common>
#include <noise>
uniform vec3 uShip;       // thousands of light-years from the galactic centre
uniform float uArmTurn;
uniform vec2 uCentre;     // width and height of the galaxy's glow in this sky, 1 = as the model has it
in vec3 vRay;
layout(location = 0) out vec4 outStars;
layout(location = 1) out vec4 outDust;

#include <skybrush>
#include <galaxy>

// One series of stops is spaced for the clouds around the ship, the other crowds around the point
// nearest to the galactic centre. The march takes them in order.
struct Sum { float old; float oldHeat; float young; float youngHeat; float gas; float tau; float haze; };

void march(vec3 d, out Sum s) {
  s = Sum(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  float closest = -dot(uShip, d);
  float miss = max(length(uShip + d * closest), MISS_MIN);
  float a0 = asinh(-closest / miss);
  float a1 = asinh((MARCH_FAR - closest) / miss);
  float nearSize = MARCH_NEAR * (length(uShip) + CLOUD_CORE);
  float nearSpan = log(1.0 + MARCH_FAR / nearSize);
  float i = 1.0;
  float j = 1.0;
  float t = 0.0;
  for (int n = 0; n < 2 * HALF_STEPS - 1; n++) {
    float ti = nearSize * (exp(i / float(HALF_STEPS) * nearSpan) - 1.0);
    float tj = closest + miss * sinh(mix(a0, a1, j / float(HALF_STEPS)));
    float next;
    if (ti < tj) { next = ti; i += 1.0; } else { next = tj; j += 1.0; }
    float dt = max(next - t, 0.0);
    Galaxy g = galaxyAt(uShip + d * (t + 0.5 * dt));
    float block = g.dust * dt;
    // The nearest stars are drawn as points, so only light from farther away counts as glow.
    float far = (t + 0.5 * dt) / (t + 0.5 * dt + RESOLVED * nearSize / MARCH_NEAR);
    float seen = exp(-s.tau - 0.5 * block) * dt * far * far;
    // Dust takes blue light first, which looks like a lower temperature.
    float cooled = 1.0 - REDDEN * (1.0 - exp(-s.tau));
    s.old += g.old * seen;
    s.oldHeat += g.old * seen * g.oldK * 1e-4 * cooled;
    s.young += g.young * seen;
    s.youngHeat += g.young * seen * YOUNG_K * 1e-4 * cooled;
    s.gas += g.gas * seen;
    s.haze += exp(-s.tau) * (1.0 - exp(-block)) * (g.old + 2.0 * g.young);
    s.tau += block;
    t = next;
  }
}

void main() {
  vec3 d = normalize(vRay);
  Sum s;
  march(normalize(d / vec3(uCentre, 1.0) + STROKE * brush(d)), s);
  outStars = vec4(s.old, s.oldHeat, s.young, s.youngHeat);
  outDust = vec4(s.gas, s.tau, s.haze, 1.0);
}
