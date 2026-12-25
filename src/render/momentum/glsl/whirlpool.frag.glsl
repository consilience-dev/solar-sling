// BODY: the thick middle of the whirlpool, which stops a fast ship. TOP: the thin gas over it. DOME: the curtains that
// follow the field from the rim to the star. CAPS: where they strike it. GROOVE: the marks of the plane in the bowl.
#include <common>
#include <noise>
uniform float uTime;
uniform float uOpen; // 1 while the ship is in the thick gas
uniform float uCaps; // how bright the caps are
uniform float uRise; // from here on out their light reaches the plane
uniform vec4 uEdges; // of the star, of the groove, of the whirlpool: rim and end
in vec3 vAt;
in vec2 vPart;
in vec3 vEye;
in vec3 vFace;
out vec4 outColor;

const float TURN = 6.2831853;

// Bands of gas that lap one another: two copies that wind up and fade in turn, so that they never get too fine.
float bandsAt(float r, float angle, float fine, float away) {
  float rate = RATE * pow(uEdges.z / r, 1.5);
  float gas = 0.0;
  for (int i = 0; i < 2; i++) {
    float phase = uTime / WIND + 0.5 * float(i);
    float age = fract(phase);
    float at = angle + rate * (age - 0.5) * WIND + 2.4 * floor(phase) + 1.7 * float(i);
    // Longer along the way it goes than across, bent, and finer up close.
    vec2 round = vec2(cos(at), sin(at));
    float far = log(r) * fine;
    float bend = snoise(vec3(round * 3.0, 0.35 * far));
    // Far off the fine ones would only shimmer.
    float n = 0.55 * snoise(vec3(round * 3.0, 1.3 * far + 0.9 * bend)) + 0.38 * smoothstep(4500.0, 1200.0, away) * snoise(vec3(round * 7.0, 4.2 * far + 1.6 * bend + 7.0));
    n += 0.3 * smoothstep(1500.0, 250.0, away) * snoise(vec3(round * 24.0, 15.0 * far + 4.0 * bend + 3.0));
    gas += n * (1.0 - abs(2.0 * age - 1.0));
  }
  return gas;
}

// Pale gold at the rim and ember far out, as its heat falls. Truly it is whiter than that by far.
vec3 heatAt(float r) {
  float cool = smoothstep(uEdges.z, 4.0 * uEdges.z, r);
  vec3 color = mix(vec3(1.0, 0.62, 0.24), vec3(1.0, 0.44, 0.13), smoothstep(0.0, 0.3, cool));
  return mix(color, vec3(0.8, 0.2, 0.08), smoothstep(0.2, 0.9, cool));
}

void main() {
  float r = length(vAt.xz);
  float angle = atan(vAt.z, vAt.x);
  float away = length(vEye);
  vec3 eye = vEye / away;
#ifdef BODY
  // It opens round a ship in it, in a grain that the eye takes for thin gas.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (uOpen * (1.0 - smoothstep(60.0, 170.0, away)) > grain) discard;
  float gas = bandsAt(r, angle, 9.0, away);
  float rim = exp(-max(r - uEdges.z, 0.0) / 9.0);
  // Clots with dark lanes between them: it looks like a floor, and not like a cloud.
  float clots = smoothstep(-0.5, 0.8, gas);
  // Bright threads where the clots touch, as on lava.
  float threads = pow(1.0 - min(abs(gas - 0.12) * 2.2, 1.0), 5.0);
  float light = (0.05 + 1.1 * clots * clots * clots + 0.8 * threads) * pow(uEdges.z / r, 0.55);
  // The wall of the rim: clots that churn, brightest along its middle.
  float high = vAt.y / 36.0;
  float churn = snoise(vec3(angle * 13.0, high * 2.0, 0.4 * uTime)) + 0.6 * snoise(vec3(angle * 41.0, high * 5.0, 0.7 * uTime + 5.0));
  float wall = 0.25 + 1.3 * smoothstep(-0.7, 1.3, churn) * exp(-high * high * 3.0);
  light = mix(light, wall, rim);
  // Skimming along it the light comes through more of it.
  light *= 0.75 + 0.5 * pow(1.0 - abs(dot(normalize(vFace), eye)), 3.0);
  float end = smoothstep(uEdges.w, 0.7 * uEdges.w, r);
  // It glows, so what is dim is a deep red and never brown, and the hottest clots go to white.
  vec3 heat = heatAt(r);
  vec3 color = mix(vec3(0.5, 0.03, 0.07), heat * vec3(1.0, 0.55, 0.3), smoothstep(0.0, 0.5, light));
  color = mix(color, heat, smoothstep(0.35, 1.1, light));
  color = mix(color, vec3(1.0, 0.8, 0.45), smoothstep(1.0, 2.0, light));
  outColor = vec4(color * (0.03 + 1.5 * light) * end, 1.0);
#endif
#ifdef TOP
  float gas = bandsAt(r, angle + 0.8 * vPart.y, 5.0, away);
  float wisps = smoothstep(0.1, 0.9, gas);
  float edge = smoothstep(uEdges.z, uEdges.z + 60.0, r) * smoothstep(uEdges.w, 0.6 * uEdges.w, r);
  float level = abs(eye.y);
  // Seen flat along it, or from inside it, a sheet would be a wall.
  float near = smoothstep(25.0, 160.0, away) * smoothstep(0.0, 0.12, level);
  float cover = 0.42 * wisps * wisps * edge * near;
  outColor = vec4(heatAt(r) * 0.8 * cover, 0.35 * cover);
#endif
#ifdef DOME
  float t = vPart.x; // from the rim, 0, to the star, 1
  float threads = 0.5 + 0.5 * snoise(vec3(cos(angle) * 9.0, sin(angle) * 9.0, 1.6 * t - 0.5 * uTime));
  float thin = 0.5 + 0.5 * snoise(vec3(cos(angle) * 34.0, sin(angle) * 34.0, 2.5 * t - 0.9 * uTime + 9.0));
  float veil = threads * threads * (0.35 + 0.65 * thin);
  float side = 1.0 - abs(dot(normalize(vFace), eye));
  veil *= 0.25 + 0.9 * side * side;
  // It gathers toward the caps, and close by it opens for the ship.
  veil *= mix(0.45, 1.5, t * t) * smoothstep(20.0, 170.0, away);
  outColor = vec4(mix(vec3(0.72, 0.42, 1.0), vec3(0.85, 0.8, 1.0), t) * 0.8 * veil, 0.2 * veil);
#endif
#ifdef CAPS
  // The patch is brightest along its middle, and the column over it at its foot.
  float across = vPart.x > 0.5 ? COLUMN * (1.0 - 0.6 * vPart.y) : 1.0 - vPart.y * vPart.y;
  float beads = 0.75 + 0.45 * snoise(vec3(cos(angle) * 12.0, sin(angle) * 12.0, 0.8 * uTime));
  outColor = vec4(vec3(0.78, 0.6, 1.0) * 1.6 * uCaps * across * across * beads, 0.0);
#endif
#ifdef GROOVE
  float share = (r - uEdges.x) / (uEdges.y - uEdges.x);
  float light;
  if (vPart.y > 0.5) {
    // The wall at its far edge, as high as the hold reaches: a pilot who is level sees it as an even band.
    float high = abs(vAt.y) / HIGH;
    float px = fwidth(high);
    light = 0.12 + smoothstep(1.0 - 0.05 - 2.0 * px, 1.0, high) + 0.9 * smoothstep(0.05 + 2.0 * px, 0.0, high);
    float mark = abs(fract(angle / TURN * 72.0) - 0.5);
    light *= 0.35 + 0.65 * smoothstep(0.36, 0.33, mark);
  } else {
    // The plane itself: circles, closer together toward the star.
    float at = sqrt(clamp(share, 0.0, 1.0)) * 7.0;
    float px = max(fwidth(at), 1e-4);
    float line = smoothstep(2.0 * px, 0.4 * px, abs(fract(at + 0.5) - 0.5));
    light = (0.05 + 0.75 * line / (1.0 + 30.0 * px)) * smoothstep(1.02, 0.9, share);
    light *= smoothstep(20.0, 120.0, away);
  }
  // The haze glows where the caps shine on it. Nearer to the star the limb hides them, and the edge of that shadow is a
  // line. Seen flat along the plane there is more of the haze to see.
  float lit = 0.0;
  if (vPart.y < 0.5) {
    float over = r - uRise;
    lit = smoothstep(-1.0, 5.0, over) * (0.10 + 0.5 * exp(-max(over, 0.0) / 9.0)) * uEdges.x * uEdges.x / (r * r);
    lit *= uCaps * 0.32 / max(abs(eye.y), 0.18) * smoothstep(10.0, 90.0, away) * smoothstep(1.02, 0.8, share);
  }
  // Before the glow of the rim it needs a dark ground.
  outColor = vec4(vec3(0.3, 0.95, 1.0) * 0.85 * light + vec3(0.7, 0.3, 1.0) * lit, vPart.y > 0.5 ? 0.45 : 0.0);
#endif
}
