// The marks of the plane in the bowl of a fed star, and the haze that its caps light. The gas is in celestial/fed-star.
uniform float uCaps; // how bright the caps are
uniform float uRise; // from here on out their light reaches the plane
uniform vec2 uEdges; // of the star and of the groove
in vec3 vAt;
in vec2 vPart;
in vec3 vEye;
out vec4 outColor;

const float TURN = 6.2831853;

void main() {
  float r = length(vAt.xz);
  float angle = atan(vAt.z, vAt.x);
  float away = length(vEye);
  vec3 eye = vEye / away;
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
}
