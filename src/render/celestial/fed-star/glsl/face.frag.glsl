// The face of a white dwarf: a searing skin of small cells, combed along the lines of its field, deep blue at the limb.
#include <common>
#include <noise>
uniform float uClock;
uniform float uSpin;     // s for one turn
uniform float uLatitude; // of the caps
uniform float uVisor;    // how much of its light the visor lets through
in vec3 vUnit;
in vec3 vEye;
out vec4 outColor;

// Bright cells with thin dark lanes between them, or the other way round for `x` < 0.
float web(vec3 p) { return 1.0 - abs(snoise(p)); }

void main() {
  vec3 unit = normalize(vUnit);
  float away = length(vEye);
  float mu = max(dot(unit, vEye / away), 0.0);
  float a = -6.2831853 * uClock / uSpin; // by the left hand, for the picture is a mirror image of the maths
  vec3 p = vec3(cos(a) * unit.x - sin(a) * unit.z, unit.y, sin(a) * unit.x + cos(a) * unit.z);
  float px = length(fwidth(unit)); // of the ball, in radii
  // Slow broad streams bend the cells.
  float slow = 0.02 * uClock;
  float broad = snoise(p * 1.7 + slow);
  float mid = snoise(p * 5.0 + vec3(0.9 * broad, -slow, 2.0));
  vec3 q = p + 0.05 * vec3(mid, 0.6 * broad, -mid);
  // Combed: longer from pole to pole than across.
  vec3 comb = vec3(1.0, 0.45, 1.0);
  float big = web(q * 13.0 * comb + vec3(0.0, 0.10 * uClock, 0.0));
  float small = web(q * 44.0 * comb + vec3(1.2 * big, 0.17 * uClock, 5.0));
  float seen1 = 1.0 - smoothstep(0.02, 0.07, px), seen2 = 1.0 - smoothstep(0.006, 0.024, px);
  float grit = 0.0;
  float seen3 = 1.0 - smoothstep(0.002, 0.008, px);
  if (seen3 > 0.0) grit = snoise(q * 120.0 * comb + 2.0 * small) * seen3;
  float lanes = mix(0.72, big, seen1);
  float net = mix(0.72, small, seen2);
  float heat = 0.84 + 0.13 * broad + 0.10 * mid + 0.42 * (lanes * lanes - 0.55) + 0.36 * (net * net - 0.55) + 0.08 * grit;
  // Hotter round the poles, inside the ring of its caps.
  heat += 0.22 * smoothstep(sin(uLatitude), 1.0, abs(p.y));
  heat = clamp(heat, 0.0, 1.35);
  float limb = pow(mu, 0.55);
  heat *= 0.34 + 0.74 * limb;
  vec3 color = mix(vec3(0.03, 0.10, 0.55), vec3(0.16, 0.42, 1.25), smoothstep(0.0, 0.42, heat));
  color = mix(color, vec3(0.85, 1.3, 2.1), smoothstep(0.36, 0.82, heat));
  color = mix(color, vec3(3.4, 3.6, 3.9), smoothstep(0.78, 1.3, heat));
  // A thin bright air over the limb, so that its edge stands out at any speed.
  color += vec3(0.35, 0.75, 1.9) * pow(1.0 - mu, 7.0) * 1.5;
  outColor = vec4(color * (0.75 + 1.35 * mu) * uVisor, 1.0);
}
