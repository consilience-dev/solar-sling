// A tube of light: brightest along its middle. Short lights run round the ring, as on the gates.
uniform float uPower;
uniform float uClock;
uniform vec3 uColor;
in float vRound;
in vec3 vNormalW;
in vec3 vWorld;
out vec4 outColor;
void main() {
  float face = abs(dot(normalize(vNormalW), normalize(cameraPosition - vWorld)));
  float core = face * face;
  float run = vRound < 0.0 ? 0.5 : pow(fract(vRound * LIGHTS - uClock), 3.0);
  vec3 light = uColor * (0.25 + 0.75 * core) * (0.3 + 1.7 * run) + vec3(0.35) * core * run;
  outColor = vec4(light * uPower, 0.0);
}
