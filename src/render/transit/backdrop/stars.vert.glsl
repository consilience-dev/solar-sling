precision highp float;

uniform vec2 uExtent;
uniform vec2 uShift;
uniform vec2 uSpan;
uniform vec2 uResolution;
uniform float uTime;
uniform float uTwinkle;

in vec3 position;
in vec4 aStar;   // position.xy, core radius in backdrop units, glint 0..1
in vec4 aLight;  // linear colour, twinkle phase

out vec2 vP;
out vec3 vColor;
out float vGlint;
out float vReach;

const float MIN_CORE_PX = 0.8;
const float DOT_REACH = 4.5;
const float GLINT_REACH = 17.0;

void main() {
  // Wrapped, so the field has no edge. The tile is always larger than the view.
  vec2 q = mod(aStar.xy - uShift + 0.5 * uExtent, uExtent) - 0.5 * uExtent;
  float unitsPerPx = uSpan.y / uResolution.y;
  float core = max(aStar.z, MIN_CORE_PX * unitsPerPx);
  float dim = aStar.z / core;
  vReach = mix(DOT_REACH, GLINT_REACH, step(0.01, aStar.w));
  vP = position.xy * vReach;
  vGlint = aStar.w;
  float pulse = 1.0 + uTwinkle * sin(uTime * (0.6 + fract(aLight.w * 7.0)) + aLight.w * 40.0);
  vColor = aLight.rgb * dim * dim * pulse;
  gl_Position = vec4((q + position.xy * vReach * core) * 2.0 / uSpan, 0.0, 1.0);
}
