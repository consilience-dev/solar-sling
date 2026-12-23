uniform vec3 uColor;
uniform vec3 uTrack;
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
  float run = vPower.x;
  vec3 light = uColor * (0.3 * vRest + 0.9 * run * tail * tail) + vec3(1.0, 0.62, 0.22) * 3.2 * run * head;
  // The brake lights the whole band.
  light += uColor * 2.2 * vPower.y;
  // The groove itself comes and goes with its light.
  float solid = clamp(vRest + 2.5 * run + 2.0 * vPower.y, 0.0, 1.0);
  outColor = vec4(uTrack + light, solid);
}
