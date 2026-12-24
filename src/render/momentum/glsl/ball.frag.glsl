// A round station of plates, or with WRECK the burnt-out shell of one.
#include <common>
#include <noise>
#include <scars>
uniform float uTime;
uniform float uSeed;
in vec3 vUnit;
in vec3 vWorld;
out vec4 outColor;

const vec3 CREAM = vec3(0.6, 0.53, 0.43);
const vec3 SLATE = vec3(0.12, 0.14, 0.24);
const vec3 RED = vec3(0.5, 0.07, 0.06);
const vec3 RUST = vec3(0.3, 0.13, 0.07);
const vec3 WARM = vec3(1.0, 0.62, 0.25);
const vec3 COOL = vec3(0.25, 0.8, 1.0);
const vec3 EMBER = vec3(1.0, 0.24, 0.05);

float lineAt(float x, float width) {
  float px = fwidth(x);
  // Where the angle round the ball jumps from its end to its start there is no line.
  if (px > 0.5) return 0.0;
  float wide = max(width, px);
  return smoothstep(wide, wide - px, abs(fract(x + 0.5) - 0.5)) * min(1.0, width / wide);
}

void main() {
  vec3 n = normalize(vUnit);
  vec3 toEye = cameraPosition - vWorld;
  float away = length(toEye);
  vec3 eye = toEye / away;
  float lat = asin(clamp(n.y, -1.0, 1.0)) / 3.14159265;
  float lon = atan(n.z, n.x) / 6.2831853;
  float row = floor((lat + 0.5) * PLATES.x);
  float mid = abs((row + 0.5) / PLATES.x - 0.5) * 3.14159265;
  // Fewer plates in a row near the poles, so that all have about the same size.
  float count = max(3.0, floor(PLATES.y * cos(mid)));
  vec2 p = vec2(lon * count, (lat + 0.5) * PLATES.x);
  vec2 cell = vec2(mod(floor(p.x), count), row);
  float shade = hash21(cell + uSeed);
  float worn = fbm(n * 6.0 + uSeed, 4);
  float seam = max(lineAt(p.x, 0.02), lineAt(p.y, 0.03));

  vec3 c = mix(SLATE, CREAM, smoothstep(0.4, 0.45, shade));
  c = mix(c, RED, step(0.06, abs(lat)) * step(abs(lat), 0.085));
  c *= 0.75 + 0.35 * fract(shade * 9.1) + 0.6 * (worn - 0.5);
  vec3 glow = vec3(0.0);

#ifdef WRECK
  c = mix(c, RUST, smoothstep(0.4, 0.65, worn)) * 0.7;
  // Holes with ragged edges, and fire that is still going out inside.
  float torn = fbm(n * 1.7 + uSeed * 1.7, 5) + 0.08 * (shade - 0.5);
  float hole = smoothstep(TORN, TORN + 0.015, torn);
  float lip = smoothstep(TORN - 0.035, TORN, torn) - hole;
  float ribs = max(lineAt(p.x, 0.07), lineAt(p.y, 0.09));
  float fire = fbm(n * 9.0 + vec3(0.0, uTime * 0.05, uSeed), 4);
  c = mix(c, SLATE * 0.25 * (1.0 + ribs), hole) * (1.0 - 0.6 * lip);
  glow += EMBER * hole * (1.0 - 0.8 * ribs) * smoothstep(0.42, 0.75, fire) * (1.2 + 0.4 * sin(uTime * 1.7 + 9.0 * fire));
  glow += EMBER * lip * 0.35;
#else
  // Rows of lit windows, and a bright dock round the middle.
  vec2 pane = fract(p * vec2(6.0, 4.0)) - 0.5;
  float seen = 1.0 - smoothstep(0.2, 0.6, fwidth(p.y * 4.0));
  float lit = step(0.45, hash21(floor(p * vec2(6.0, 4.0)) + uSeed)) * step(0.55, fract(shade * 5.3));
  float window = step(abs(pane.x), 0.28) * step(abs(pane.y), 0.24);
  // Too small to be seen one by one, the windows become an even light.
  glow += WARM * lit * mix(0.13, window, seen) * 1.6;
  float dock = smoothstep(0.03, 0.026, abs(lat));
  c = mix(c, SLATE * 0.6, dock);
  float beat = pow(fract(lon * 12.0 - uTime * 0.4), 5.0);
  glow += COOL * smoothstep(0.012, 0.008, abs(lat)) * (0.8 + 2.4 * beat);
#endif
  c *= 1.0 - 0.7 * seam;
  float rim = pow(1.0 - saturate1(dot(n, eye)), 3.0);
  scarAt(vWorld, normalize(vUnit), c, n, glow);

  float key = saturate1(dot(n, normalize(vec3(-0.45, 0.7, 0.55))));
  float fill = saturate1(dot(n, normalize(vec3(0.6, -0.5, -0.4))));
  c *= vec3(0.12, 0.12, 0.2) + vec3(1.2, 1.05, 0.86) * key + vec3(0.3, 0.24, 0.55) * fill;
  c += vec3(0.16, 0.24, 0.5) * rim * 0.7;
  outColor = vec4(c + glow, 1.0);
}
