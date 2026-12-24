// Dark cells in a golden frame. They fill with light from the ship outward, so the fans show the charge.
#include <common>
#include <noise>
uniform float uTime;
uniform float uCharge; // 0 to 1
uniform float uLight; // what comes in now, 0 to 1
uniform float uOut;
in vec2 vAt;
in vec3 vWorld;
in vec3 vNormal;
flat in float vPanel;
out vec4 outColor;

const vec3 GLASS = vec3(0.012, 0.03, 0.1);
const vec3 GOLD = vec3(0.75, 0.42, 0.12);
const vec3 LIGHT = vec3(0.62, 0.86, 1.25);

void main() {
  vec3 eye = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  float facing = abs(dot(n, eye));
  float rows = 6.0;
  vec2 cell = vec2(vAt.x * 2.0, vAt.y * rows);
  vec2 inCell = abs(fract(cell) - 0.5);
  float side = min(vAt.x, 1.0 - vAt.x);
  vec2 px = fwidth(cell);
  float rib = max(smoothstep(0.5 - 0.06 - px.y, 0.5 - 0.04, inCell.y) * 0.8, smoothstep(0.5 - 0.03 - px.x, 0.5 - 0.02, inCell.x) * 0.5);
  float frame = max(smoothstep(0.07, 0.05, side), smoothstep(0.965, 0.975, vAt.y));
  float row = floor(cell.y) / rows;
  // The row that is being filled now is as bright as it is full.
  float full = saturate1((uCharge - row) * rows);
  float wave = pow(0.5 + 0.5 * sin(vAt.y * 9.0 + uTime * (4.0 + 10.0 * uLight) + vPanel * 0.7), 4.0);
  float sheen = pow(1.0 - facing, 4.0);
  vec3 c = GLASS * (1.0 + 3.0 * sheen) + LIGHT * full * (0.55 + 0.12 * sin(uTime * 3.0 + vPanel));
  c += LIGHT * wave * uLight * (0.25 + 0.5 * full);
  c = mix(c, GOLD * (0.25 + 0.6 * saturate1(n.y) + 0.5 * uLight), max(frame, rib * 0.75));
  outColor = vec4(c, 1.0);
}
