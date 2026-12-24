// The line from the ship to its anchor. As wide on the screen near and far.
uniform vec3 uAnchor;
uniform vec3 uShip;
uniform vec2 uPicture;
uniform float uPx;
uniform float uFallen; // of a parted line, above 0 to 1
uniform float uTime;
uniform float uBreak; // where it gives, as a share of its length from the ship
out vec2 vAt; // along, 0 to 1, and across, -1 to 1

vec3 at(float t) {
  vec3 p = mix(uShip, uAnchor, t);
  if (uFallen <= 0.0) return p;
  // The ends of a parted line whip about: the more the closer to the break.
  vec3 along = uAnchor - uShip;
  vec3 aside = normalize(cross(along, abs(along.y) < 0.9 * length(along) ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  float loose = t < uBreak ? t / uBreak : (1.0 - t) / (1.0 - uBreak);
  float far = length(along) * uBreak * 0.45 * sqrt(uFallen) * loose * loose;
  float turn = t / uBreak * 5.0 + uTime * 9.0;
  return p + far * (aside * sin(turn) + cross(normalize(along), aside) * cos(turn));
}

void main() {
  // Half of the points for the short end at the ship of a parted line, which is the one in sight.
  float t = position.x + 0.5;
  if (uFallen > 0.0) t = t < 0.5 ? 2.0 * t * uBreak : mix(uBreak, 1.0, 2.0 * t - 1.0);
  vAt = vec2(t, position.y * 2.0);
  mat4 all = projectionMatrix * viewMatrix;
  vec4 p = all * vec4(at(vAt.x), 1.0);
  vec4 q = all * vec4(at(vAt.x + (uFallen > 0.0 ? 0.001 : 0.01)), 1.0);
  // Close to the camera's plane a direction on the screen means nothing.
  vec2 way = q.xy / max(q.w, 0.1) - p.xy / max(p.w, 0.1);
  way /= uPicture;
  way = dot(way, way) > 1e-8 ? normalize(way) : vec2(1.0, 0.0);
  p.xy += vec2(-way.y, way.x) * vAt.y * uPx * uPicture * p.w;
  gl_Position = p;
}
