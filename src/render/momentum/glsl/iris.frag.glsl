// The shutter of a gate: blades that meet in its middle, and that turn outward as it opens.
#include <common>
#include <noise>
uniform float uTime;
uniform float uOpen; // 0 to 1
uniform float uCharge; // 0 to 1
uniform vec3 uShut;
uniform vec3 uFree;
in vec2 vP; // -1 to 1
out vec4 outColor;

const float BLADES = 7.0;

void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float hole = uOpen * 1.05;
  float inside = -1.0;
  float seam = 9.0;
  float shade = 0.0;
  for (float i = 0.0; i < BLADES; i++) {
    float a = 6.2831853 * i / BLADES + 1.4 * uOpen;
    vec2 way = vec2(cos(a), sin(a));
    float over = dot(vP, way) - hole;
    float along = dot(vP, vec2(-way.y, way.x));
    inside = max(inside, over);
    // Each blade's edge runs on over the next one to the rim.
    if (along > -0.01) {
      seam = min(seam, abs(over));
      if (over > 0.0 && over < 0.75) shade = hash11(i + 2.0);
    }
  }
  if (inside < 0.0) discard;
  float px = fwidth(r);
  float wide = max(0.018, 1.2 * px);
  float edge = smoothstep(wide, 0.35 * wide, min(seam, inside));
  float rim = smoothstep(0.86, 0.9, r);
  // Ribs across the steel, too fine to be seen from far away.
  float ribs = mix(1.0, 0.75 + 0.25 * smoothstep(0.35, 0.5, abs(fract(r * 9.0) - 0.5)), smoothstep(0.03, 0.01, px));
  vec3 steel = vec3(0.055, 0.06, 0.1) * (0.7 + 0.9 * shade) * ribs * (1.25 - 0.5 * r);
  vec3 lamp = mix(uShut, uFree, smoothstep(0.0, 0.25, uOpen));
  float beat = 0.8 + 0.2 * sin(uTime * 2.2);
  float flash = 4.0 * uOpen * (1.0 - uOpen);
  vec3 c = mix(steel, vec3(0.12, 0.11, 0.13), rim);
  c += lamp * (1.5 * edge * beat + 0.07 * (1.0 - r) + 0.5 * flash * edge + 0.35 * flash * exp(-6.0 * inside));
  // A lamp on the rim at the foot of each blade.
  float foot = abs(fract(atan(vP.y, vP.x) * BLADES / 6.2831853) - 0.5);
  c += lamp * 1.6 * beat * smoothstep(0.09, 0.05, foot) * smoothstep(0.05, 0.02, abs(r - 0.94));
  // The rim fills up like a clock, from the top, as the charge comes in.
  float hand = fract(atan(vP.x, vP.y) / 6.2831853);
  float gauge = smoothstep(0.76, 0.76 + 2.0 * px + 0.005, r) * smoothstep(0.86, 0.86 - 2.0 * px - 0.005, r);
  float lit = step(hand, uCharge) * step(0.001, uCharge);
  float ticks = mix(1.0, step(0.12, abs(fract(hand * 20.0 + 0.5) - 0.5)), smoothstep(0.03, 0.01, px));
  c = mix(c, lamp * mix(0.05, 1.9, lit * ticks), gauge);
  outColor = vec4(c, 1.0);
}
