// DOME: the curtains of gas that fall along the field from the rim to the star. CAPS: where they strike it.
// GLOW: the light of those on the star's face. All of it turns with the star.
uniform sampler2D uThreads;
uniform float uClock;
uniform float uSpin;           // s for one turn
uniform float uCaps;           // how bright the caps are
uniform vec4 uEdges;
in vec3 vAt;
in vec2 vPart;
in vec3 vEye;
in vec3 vFace;
out vec4 outColor;

const float TAU = 6.2831853;

vec4 rowOf(float row, float x) { return textureLod(uThreads, vec2(fract(x), (row + 0.5) / 256.0), 0.0); }

// Lines of falling gas, `count` of them round the star. They are thin, and each has its own strength.
float lines(float turn, float count, float along, float wide, float px) {
  float v = turn * count, j = floor(v), f = v - j - 0.5;
  float row = mod(mod(j, count) * 7.0 + count, 256.0);
  vec4 own = rowOf(row, along);
  float place = 0.55 * rowOf(row, 0.13).g;
  float w = wide + px * count;
  float line = exp(-(f - place) * (f - place) / (w * w)) * wide / w * (1.0 - 4.0 * f * f);
  float strength = clamp(0.35 + 2.6 * rowOf(row, 0.61).r, 0.0, 1.3);
  return line * strength * clamp(0.6 + 1.9 * own.a + 0.9 * own.g, 0.0, 1.8);
}

void main() {
  float turn = fract(atan(vAt.z, vAt.x) / TAU - uClock / uSpin);
  // The seam of the angle must not count as a wide pixel.
  float across = length(vAt.xz) * TAU;
  float px = length(vec2(length(dFdx(vAt)), length(dFdy(vAt)))) / across;
  float away = length(vEye);
  vec3 eye = vEye / away;
  float side = max(1.0 - abs(dot(normalize(vFace), eye)), 0.0);
#ifdef DOME
  float t = clamp(vPart.x, 0.0, 1.0); // from the rim, 0, to the star, 1
  // It falls ever faster.
  float along = 0.55 * t - 0.05 * uClock + 0.5 * vPart.y;
  float all = lines(turn, 72.0, along, 0.10, px) + 0.8 * lines(turn, 190.0, 1.3 * along, 0.13, px);
  float sheet = clamp(0.5 + 2.2 * rowOf(17.0, turn).b + 1.4 * rowOf(90.0, 3.0 * turn + 0.1 * along).a, 0.0, 1.5);
  float veil = 0.10 * sheet * (0.3 + side * side) + all * (0.35 + 0.65 * sheet) * 0.62;
  // Close by it opens for the ship.
  veil *= mix(0.34, 1.5, t * t * t) * smoothstep(25.0, 220.0, away) * (0.55 + 0.45 * side);
  veil += 0.35 * exp(-t * 26.0) * sheet * smoothstep(25.0, 220.0, away);
  vec3 hue = mix(vec3(1.0, 0.55, 0.42), vec3(0.56, 0.36, 1.0), smoothstep(0.0, 0.22, t));
  hue = mix(hue, vec3(0.86, 0.78, 1.0), t * t * t);
  outColor = vec4(hue * veil, 0.12 * veil);
#endif
#ifdef CAPS
  bool isColumn = vPart.x > 0.5;
  // The patch is brightest along its middle, and the column over it at its foot.
  float shape = isColumn ? COLUMN * (1.0 - 0.6 * vPart.y) : 1.0 - vPart.y * vPart.y;
  // It burns brightest at the feet of the lines, and flickers there.
  float feet = 0.62 + 0.9 * lines(turn, 72.0, 0.55 - 0.16 * uClock, 0.16, px) + 0.5 * rowOf(40.0, 9.0 * turn - 0.3 * uClock).a;
  float light = shape * shape * feet * uCaps;
  outColor = vec4(mix(vec3(0.62, 0.36, 1.0), vec3(1.0, 0.88, 1.0), smoothstep(0.15, 1.3, light)) * 2.1 * light, 0.0);
#endif
#ifdef GLOW
  float d = clamp(vPart.y, -1.0, 1.0);
  float light = d < 0.0 ? pow(1.0 + d, 3.0) : pow(1.0 - d, 3.0) * exp(-2.5 * d);
  // Rays of light over the face, one from each foot.
  light *= 0.75 + 0.7 * lines(turn, 72.0, 0.55 - 0.16 * uClock, 0.3, px);
  outColor = vec4(vec3(0.56, 0.3, 1.0) * 0.9 * uCaps * light, 0.35 * light);
#endif
}
