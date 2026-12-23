uniform vec3 uColor;
in float vPlace;
flat in vec2 vPower;
flat in float vRest;
flat in float vWay;
out vec4 outColor;

void main() {
  // Each light has a hard front and a long soft tail behind it, so that a still picture shows which way it runs.
  float behind = fract(vWay * -vPlace);
  float tail = 1.0 - smoothstep(0.0, TAIL, behind);
  float head = pow(tail, 6.0);
  float run = vPower.x + vPower.y;
  // The catch lights the whole hoop.
  vec3 c = uColor * (vRest + 0.06 * vPower.x + 0.55 * vPower.y + run * 0.8 * tail * tail);
  outColor = vec4(c + vec3(0.75, 0.9, 1.0) * run * 1.6 * head, 1.0);
}
