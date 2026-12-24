#include <common>
uniform float uTime;
in vec3 vWorld;
in vec3 vNormal;
in vec2 vTurn;
flat in vec3 vColor;
flat in vec4 vState;
flat in vec4 vRim;
out vec4 outColor;

const vec3 CREAM = vec3(0.62, 0.55, 0.45);
const vec3 SLATE = vec3(0.1, 0.11, 0.16);
const vec3 GOLD = vec3(1.0, 0.68, 0.12);

float bar(vec2 p, vec2 at, vec2 size) {
  vec2 d = abs(p - at) - size;
  return 1.0 - smoothstep(0.0, 0.06, max(d.x, d.y));
}
// Seven bars, for a figure one unit high.
float figure(vec2 p, int n) {
  int bits = int[10](63, 6, 91, 79, 102, 109, 125, 7, 127, 111)[n];
  vec2 flat_ = vec2(0.2, 0.05);
  vec2 tall = vec2(0.05, 0.2);
  float on = 0.0;
  if ((bits & 1) != 0) on = max(on, bar(p, vec2(0.0, 0.46), flat_));
  if ((bits & 2) != 0) on = max(on, bar(p, vec2(0.24, 0.23), tall));
  if ((bits & 4) != 0) on = max(on, bar(p, vec2(0.24, -0.23), tall));
  if ((bits & 8) != 0) on = max(on, bar(p, vec2(0.0, -0.46), flat_));
  if ((bits & 16) != 0) on = max(on, bar(p, vec2(-0.24, -0.23), tall));
  if ((bits & 32) != 0) on = max(on, bar(p, vec2(-0.24, 0.23), tall));
  if ((bits & 64) != 0) on = max(on, bar(p, vec2(0.0), flat_));
  return on;
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(cameraPosition - vWorld);
  float key = saturate1(dot(n, normalize(vec3(-0.6, 0.65, 0.35))));
  float back = saturate1(dot(n, normalize(vec3(0.3, 0.2, -1.0))));
  float rim = pow(1.0 - saturate1(dot(n, toEye)), 3.0);
  float light = vState.x;

#ifdef BUOY
  // The lights run toward the ring, one after another.
  float beat = pow(fract(uTime * RUNS + vState.w), 4.0);
  outColor = vec4(SLATE * (0.3 + key) + mix(vColor, vec3(1.0), 0.3 * beat) * light * (1.4 + 5.0 * beat), 1.0);
#else
  float place = vTurn.x * SEGMENTS;
  float slot = floor(place);
  float x = place - slot - 0.5;            // -0.5 to 0.5 along one segment
  float tube = vTurn.y * 6.2831853;
  float inner = -cos(tube);                // 1 on the side of the opening
  float front = sin(tube);                 // 1 and -1 on the two faces
  float along = x * 6.2831853 / SEGMENTS;  // in shares of the radius
  float out_ = (front > 0.0 ? 1.5707963 - tube : tube - 4.712389) * TUBE;

  vec3 paint = mod(slot, 2.0) < 0.5 ? CREAM : SLATE;
  float joint = smoothstep(0.5, 0.46, abs(x));
  // Grooves and rivets that only a close ship can see.
  float away = distance(cameraPosition, vWorld);
  float close = 1.0 - smoothstep(CLOSE.x, CLOSE.y, away);
  float groove = smoothstep(0.06, 0.12, abs(fract(vTurn.y * 8.0) - 0.5)) * smoothstep(0.03, 0.06, abs(abs(x) - 0.3));
  float rivet = smoothstep(0.012, 0.006, length(vec2(abs(along) - 0.11, abs(out_) - 0.035)));
  paint *= mix(1.0, 0.55 + 0.45 * groove + 0.5 * rivet, close);
  vec3 c = paint * (0.1 + 1.1 * key + 0.35 * back) * joint + paint * 0.5 * rim;

  // A lit strip all round the opening, broken at the joints.
  c += vColor * light * 1.7 * smoothstep(0.62, 0.8, inner) * joint;
  // A thin line on the outside, for ships that see the ring from its edge.
  c += vColor * light * 1.1 * smoothstep(0.95, 0.98, -inner) * joint;
  c += vColor * light * 0.28 * rim;
  // From afar the strip is thinner than a pixel, and its light seems to come from the whole tube.
  c += vColor * light * 0.75 * smoothstep(WASH.x, WASH.y, away);

  bool plate = vState.z > 0.5 && mod(slot, SEGMENTS / 4.0) < 0.5;
  if (plate) {
    vec2 p = vec2(front > 0.0 ? -along : along, out_) / (TUBE * 1.5);
    float on = figure(p, int(vState.z + 0.5) % 10);
    float board = step(abs(p.x), 0.62) * step(0.35, abs(front));
    c = mix(c, vec3(0.01, 0.012, 0.02), board) + vec3(1.0) * on * board * (0.25 + 1.5 * light);
  } else {
    float lamp = smoothstep(LAMP, 0.6 * LAMP, length(vec2(along, out_)));
    float run = pow(fract(uTime * RUNS - slot * 3.0 / SEGMENTS), 3.0);
    // While a chain lives, lamps are gold and go out one by one until its time is up.
    bool chained = vState.y >= 0.0;
    float lit = chained ? step(vTurn.x, vState.y) : 1.0;
    vec3 hue = chained ? GOLD : mix(vColor, vec3(1.0), 0.35);
    c = mix(c, hue * light * lit * (1.3 + 2.2 * run) + 0.02, lamp);
  }
  // Its whole outside is lit: white if the ship drifts through it, or in the colour of what the flight says of it.
  // Dashes are every other pair of segments. What lies between them goes dark, so that they show from afar.
  float gap = vRim.w * step(1.5, mod(slot, 4.0));
  c *= 1.0 - 0.85 * gap;
  c += vRim.rgb * (1.0 - gap) * (1.5 * smoothstep(0.45, 0.75, -inner) + 0.5 * rim);
  outColor = vec4(c, 1.0);
#endif
}
