// The jets: two thin cones of threads that shoot out along the axis. A ray meets one at the point where it is nearest to
// the axis, and what it gathers there is summed in closed form.
const float JET_FOOT = 0.10, JET_OPEN = 0.045;   // half as wide as it is at its foot, and how fast it widens
uniform float uJets;
uniform vec3 uJetColor;
uniform vec3 uJetCore;
uniform sampler2D uSmoke;   // the tiling gas of the usual black hole: streaks along x

// `p` is that point, `dir` the way of the light there, `foot` the size of a pixel.
vec3 jetAt(vec3 p, vec3 dir, float foot) {
  float high = abs(p.z);
  float wide = JET_FOOT + JET_OPEN * high;
  float across = length(p.xy);
  float bright = smoothstep(1.0, 3.0, high) * exp(-high * 0.075) * smoothstep(64.0, 26.0, high);
  float near = across / wide;
  if (near > 3.2 || bright < 0.004) return vec3(0.0);
  float slant = max(length(cross(dir, vec3(0.0, 0.0, 1.0))), 0.12);
  // Sideways across the picture, -1 to 1 over the jet.
  vec3 over = normalize(cross(dir, vec3(0.0, 0.0, 1.0)) + vec3(1e-5, 0.0, 0.0));
  float x = dot(p, over) / wide;
  float lod = clamp(log2(max(foot * 40.0, 1.0)), 0.0, 5.0);
  float run = log(high + 1.5);
  float up = p.z > 0.0 ? 0.0 : 0.37;
  // Threads on the near and on the far side of the cone, that wind round it as they shoot out.
  float lit = 0.0, soft = 0.0;
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? 1.0 : -1.0;
    float round = asin(clamp(x * 0.62, -1.0, 1.0)) * side;
    vec2 uv = vec2(run * 0.55 - uClock * 0.085, round * 0.20 + side * (0.10 * run - 0.012 * uClock) + 0.31 * side + up);
    vec4 g = textureLod(uSmoke, uv, lod);
    vec4 k = textureLod(uSmoke, uv * vec2(0.5, 2.6) + 0.4, lod + 1.0);
    lit += 0.5 * (g.b * g.b * 1.5 + k.b * k.b);
    soft += 0.5 * g.g;
  }
  float cone = exp(-near * near);
  float core = exp(-near * near * 9.0);
  // Knots of brighter gas run outward.
  float knot = 0.7 + 0.6 * textureLod(uSmoke, vec2(run * 0.35 - uClock * 0.085, 0.77 + up), 2.0).g;
  float gain = uJets * bright * knot * 1.7725 * wide / slant;
  return gain * (cone * (0.12 + 0.5 * soft + 2.1 * lit) * uJetColor + core * (0.35 + 0.9 * lit) * uJetCore);
}
