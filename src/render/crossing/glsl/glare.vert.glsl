// A quad round a point that is infinitely far away.
uniform vec3 uTo;     // unit direction
uniform float uReach; // half its size, as a tangent
uniform vec3 uLevel;  // the plane of the galaxy's band is square to this
out vec2 vAt;
void main() {
  // The picture is upright with the galaxy, so that the band's bar lies along the band.
  vec3 side = normalize(cross(uTo, uLevel));
  vec3 high = cross(side, uTo);
  vAt = position.xy * uReach;
  vec3 at = uTo + side * vAt.x + high * vAt.y;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * at, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
}
