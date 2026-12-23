#include <neutronstar/common>
uniform float uField;
uniform float uArc;
uniform float uPxRadius;
uniform vec3 uArcColor;
uniform vec3 uBurst;
in vec2 vUv;
in vec3 vRest;
in vec3 vLocal;
flat in vec4 vLine;
flat in float vArcLife;
flat in vec3 vToEye;     // magnetic frame
in float vThin;
out vec4 outColor;

void main() {
  float r = length(vLocal);
  float v2 = vUv.y * vUv.y;
  float line = exp(-5.0 * v2) - exp(-5.0);
  vec3 color;
  if (vLine.w > 0.5) {
    float hot = exp(-40.0 * v2);
    color = (uArcColor * line + vec3(1.0, 0.9, 1.0) * hot * 1.2) * uArc * vArcLife * (1.0 + uBurst.x) *
            smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
  } else {
    // Charge climbs from one pole to the other in long soft pulses.
    float lane = vLine.z * 40.0 + uSeed;
    float flow = valueNoise(vec2(vUv.x * 5.0 - uClock * mix(0.5, 1.1, vLine.z), lane));
    float bead = smoothstep(0.55, 0.95, flow);
    float foot = exp(-0.4 * (r - 1.0));
    color = mix(uTint, uBlue, saturate1(foot + 0.5 * bead)) * line * uField *
            (0.12 + 1.5 * bead + 2.4 * foot) * (1.0 + 1.5 * uBurst.x);
  }
  // Hidden by the star, and dimmer on the far side so the cage reads as round.
  float depth = -dot(vLocal, vToEye);
  float miss = sqrt(max(r * r - depth * depth, 0.0));
  float hidden = step(0.0, depth) * (1.0 - smoothstep(0.92, 1.08, miss));
  color *= (1.0 - hidden) * mix(1.0, 0.4, smoothstep(-0.7, 0.7, depth / max(r, 1.0)));
  // On a very small star the cage would only smudge the point.
  color *= smoothstep(2.5, 7.0, uPxRadius);
  outColor = vec4(color * vThin * nsDoppler(nsRay(vRest)), 0.0);
}
