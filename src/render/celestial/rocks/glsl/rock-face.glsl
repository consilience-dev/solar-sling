// A rock is a ball of six faces, like a cube blown up. A place on a face is -1 to 1 both ways, and a little past
// that is still a place, on the neighbour: this is why the pictures of the faces have a rim, and no seams.
const float FACE_ANGLE = 0.785398163397;

void faceAxes(int face, out vec3 u, out vec3 v, out vec3 w) {
  float s = (face & 1) == 0 ? 1.0 : -1.0;
  if (face < 2) { w = vec3(s, 0, 0); u = vec3(0, 0, -s); v = vec3(0, 1, 0); }
  else if (face < 4) { w = vec3(0, s, 0); u = vec3(1, 0, 0); v = vec3(0, 0, -s); }
  else { w = vec3(0, 0, s); u = vec3(s, 0, 0); v = vec3(0, 1, 0); }
}
vec3 faceWay(int face, vec2 at) {
  vec3 u, v, w;
  faceAxes(face, u, v, w);
  at = tan(at * FACE_ANGLE);
  return normalize(w + at.x * u + at.y * v);
}
// Which face a way out of the middle goes through (z), and where.
vec3 faceOf(vec3 d) {
  vec3 a = abs(d);
  int face = a.x >= a.y && a.x >= a.z ? (d.x > 0.0 ? 0 : 1) : a.y >= a.z ? (d.y > 0.0 ? 2 : 3) : (d.z > 0.0 ? 4 : 5);
  vec3 u, v, w;
  faceAxes(face, u, v, w);
  return vec3(atan(vec2(dot(d, u), dot(d, v)) / dot(d, w)) / FACE_ANGLE, float(face));
}
