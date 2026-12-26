#include <common>
// One film of a fire, played on a card that faces the camera.
// Between two frames each part of the picture slides along its own flow, so slow motion stays smooth.

uniform sampler2D tFire;
uniform sampler2D tSmoke;
uniform sampler2D tFlow;
uniform vec2 uGrid;
uniform float uFrames;
uniform float uFrame;
uniform float uFlowRange;
uniform float uShare;
uniform vec3 uGlow;
uniform vec3 uKey;
uniform vec3 uAround;
in vec2 vUv;
out vec4 outColor;

vec2 place(vec2 uv, float frame) {
  vec2 cell = vec2(mod(frame, uGrid.x), floor(frame / uGrid.x));
  return (cell + clamp(uv, 0.004, 0.996)) / uGrid;
}

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  float a = min(floor(uFrame), uFrames - 1.0);
  float b = min(a + 1.0, uFrames - 1.0);
  float f = uFrame - a;
  vec2 dx = dFdx(uv) / uGrid;
  vec2 dy = dFdy(uv) / uGrid;

  vec2 flowA = (textureGrad(tFlow, place(uv, a), dx, dy).xy * 2.0 - 1.0) * uFlowRange;
  vec2 flowB = (textureGrad(tFlow, place(uv, b), dx, dy).xy * 2.0 - 1.0) * uFlowRange;
  vec2 atA = place(uv - flowA * f, a);
  vec2 atB = place(uv + flowB * (1.0 - f), b);

  vec3 fire = mix(textureGrad(tFire, atA, dx, dy).rgb, textureGrad(tFire, atB, dx, dy).rgb, f);
  vec3 smoke = mix(textureGrad(tSmoke, atA, dx, dy).rgb, textureGrad(tSmoke, atB, dx, dy).rgb, f);
  // The sheet keeps bright light on a curve: undo it.
  fire = min(fire * fire, 0.985);
  vec3 light = fire / (1.0 - fire) * uGlow + smoke.g * uKey + smoke.b * uAround;
  outColor = vec4(light, smoke.r) * uShare;
}
