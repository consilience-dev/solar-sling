uniform float uShow; // 0 to 1
uniform float uGone; // how much of its way each star has gone
uniform vec3 uCourse;
uniform vec3 uSide;
uniform vec3 uHigh;
in vec4 aStar; // angle round the course, distance from the ship's line, place along it, random number
out vec2 vAt;
out vec3 vColor;

// The seen place for a tangent of half the angle to the course. It grows evenly with the way that is gone.
vec3 seenAt(vec2 at) {
  float r2 = dot(at, at);
  return (1.0 - r2) * uCourse + 2.0 * (at.x * uSide + at.y * uHigh);
}

void main() {
  float gone = fract(aStar.z + uGone);
  float head = REACH * gone / aStar.y;
  float tail = max(0.0, head - TRACE.x * REACH / aStar.y);
  vec2 out2 = vec2(cos(aStar.x), sin(aStar.x));
  float near = 1.0 / (0.35 + aStar.y);
  float wide = TRACE.y * near * (0.4 + smoothstep(0.0, 0.6, head));
  vec2 at = out2 * mix(tail, head, position.x) + vec2(-out2.y, out2.x) * wide * position.y;
  vAt = position.xy;
  // Blue-shifted without end, so hot stars and cool ones are nearly the same blue-white.
  vColor = mix(vec3(0.5, 0.7, 1.0), vec3(1.0, 0.95, 0.88), aStar.w * aStar.w);
  float light = smoothstep(0.02, 0.16, head) * (1.0 - smoothstep(0.85, 1.0, gone)) * step(aStar.w, 0.15 + uShow);
  vColor *= LIGHT * light * uShow * near * 0.6;
  vec3 seen = seenAt(at);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * seen, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
  // Beyond the side of the ship nothing is drawn.
  if (light <= 0.0 || head > 1.6) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
