precision highp float;
/*
 * The last look back from a black hole: all of the sky is squeezed into a disc overhead that closes, stretched
 * along its edge, reddening, until nothing is left.
 */
uniform sampler2D tPicture;
uniform float uClose;  // 0 = the untouched picture, 1 = gone
uniform float uWarp;   // 0 = plain fade for reduced motion
uniform float uAspect;
const int TAPS = 16;
in vec2 vUv;
out vec4 outColor;

vec3 picture(vec2 uv) {
  // Mirrored outside, so the squeezed sky has no edge. The copies go dark, or a second hole shows in them.
  vec2 beyond = max(abs(uv - 0.5) - 0.5, 0.0);
  float keep = 1.0 - 0.8 * smoothstep(0.0, 0.3, length(beyond));
  return keep * min(textureLod(tPicture, 1.0 - abs(mod(uv, 2.0) - 1.0), 0.0).rgb, vec3(24.0));
}

void main() {
  float k = uClose * uWarp;
  vec2 centre = vec2(0.5, 0.5 + 0.16 * smoothstep(0.0, 0.7, k));
  vec2 p = (vUv - centre) * vec2(uAspect, 1.0);
  float r = length(p);
  // Starts well outside the corners.
  float radius = mix(1.5, 0.0, smoothstep(0.0, 1.0, k)) + 1e-4;
  float s = r / radius;
  float edge = max(1.0 - s * s, 0.0);
  // The map from what is seen to where the light came from: gentle in the middle, wild at the edge.
  float squeeze = mix(1.0, 0.35 / radius + 0.65, smoothstep(0.0, 0.35, k));
  float pull = 1.0 + 1.6 * smoothstep(0.0, 0.25, k) * (1.0 / sqrt(edge + 0.02) - 1.0) * 0.35;
  vec2 from = centre + p * squeeze * pull / vec2(uAspect, 1.0);

  // Light near the edge is smeared around the disc.
  vec3 c = vec3(0.0);
  float smear = 0.16 * smoothstep(0.35, 1.0, s) * smoothstep(0.0, 0.3, k);
  // A shifted start per pixel turns the separate copies into one soft smear.
  float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  for (int i = 0; i < TAPS; i++) {
    float a = smear * (2.0 * (float(i) + 0.5 + shift) / float(TAPS) - 1.0);
    vec2 q = (from - centre) * vec2(uAspect, 1.0);
    q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
    c += picture(centre + q / vec2(uAspect, 1.0));
  }
  c /= float(TAPS);

  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float red = smoothstep(0.08, 0.75, uClose);
  c = mix(c, grey * vec3(1.9, 0.5, 0.12), red * 0.85);
  c *= mix(1.0, 0.55, red);

  float px = fwidth(s);
  float inside = k > 0.0 ? 1.0 - smoothstep(1.0 - 2.0 * px - 0.015, 1.0, s) : 1.0;
  c *= inside;
  // The ring of light that has circled the hole.
  float w = (s - 0.985) / (0.012 + 1.5 * px);
  float glow = smoothstep(0.02, 0.3, k) * (1.0 - smoothstep(0.86, 1.0, k));
  c += mix(vec3(3.0, 1.7, 0.7), vec3(2.6, 0.45, 0.08), red) * exp(-w * w) * glow;
  c += vec3(0.5, 0.12, 0.03) * exp(-abs(s - 0.985) * 14.0) * glow * 0.6;

  outColor = vec4(c * (1.0 - smoothstep(0.82, 1.0, uClose)), 1.0);
}
