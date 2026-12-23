in vec2 vBand;      // turn 0..1, signed distance from the line in px
in vec4 vColor;
flat in vec2 vDash; // dashes per turn, share that is drawn
flat in float vHalf;
out vec4 outColor;

in vec3 vScreen;
uniform vec4 uClear; // a disc on the screen that is kept free: centre and radius in reference px, what is left

void draw() {
  float d = abs(vBand.y) - vHalf;
  float line = 1.0 - smoothstep(-0.5, 0.5, d);
  // A dark edge keeps the ring readable against the white core of the galaxy.
  float shade = 0.75 * (1.0 - smoothstep(0.5, 5.0, d)) * (1.0 - line);
  float dash = 1.0;
  if (vDash.x > 0.5) {
    float t = vBand.x * vDash.x;
    float w = max(fwidth(t), 1e-4);
    dash = 1.0 - smoothstep(-w, w, abs(fract(t) - 0.5) - 0.5 * vDash.y);
  }
  // The edge fades more slowly than the line, so faint rings stay visible on white.
  float ink = line * vColor.a;
  float a = ink + shade * sqrt(vColor.a);
  if (a * dash < 0.004) discard;
  outColor = vec4(vColor.rgb * ink / a, a * dash);
}

void main() {
  draw();
  float away = distance(vScreen.xy / vScreen.z, uClear.xy);
  outColor.a *= mix(uClear.w, 1.0, smoothstep(0.8 * uClear.z, uClear.z + 0.001, away));
}
