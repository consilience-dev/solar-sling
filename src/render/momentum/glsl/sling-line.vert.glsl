// The line from the ship to its anchor, or the quarter turn that lies ahead. As wide on the screen near and far.
uniform vec3 uAnchor;
uniform vec3 uShip;
uniform vec3 uAlong; // the way on, square to the line and as long as it
uniform vec2 uPicture;
uniform float uPx;
out vec2 vAt; // along, 0 to 1, and across, -1 to 1

vec3 at(float t) {
#ifdef ARC
  float a = t * TURN;
  return uAnchor + (uShip - uAnchor) * cos(a) + uAlong * sin(a);
#else
  return mix(uShip, uAnchor, t);
#endif
}

void main() {
  vAt = vec2(position.x + 0.5, position.y * 2.0);
  mat4 all = projectionMatrix * viewMatrix;
  vec4 p = all * vec4(at(vAt.x), 1.0);
  vec4 q = all * vec4(at(vAt.x + 0.01), 1.0);
  // Close to the camera's plane a direction on the screen means nothing.
  vec2 way = q.xy / max(q.w, 0.1) - p.xy / max(p.w, 0.1);
  way /= uPicture;
  way = dot(way, way) > 1e-8 ? normalize(way) : vec2(1.0, 0.0);
  p.xy += vec2(-way.y, way.x) * vAt.y * uPx * uPicture * p.w;
  gl_Position = p;
}
