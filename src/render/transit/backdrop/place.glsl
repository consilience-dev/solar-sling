// Kinds of place, in the order of PLACE_KINDS in places.ts.
const int NEBULA = 0;
const int OPEN = 1;
const int PLANE = 2;
const int CLUSTER = 3;
const int HALO = 4;
const int BULGE = 5;
const int DARK_CLOUD = 6;
const int REMNANT = 7;

uniform int uPlace;
uniform vec4 uCloud;    // river, patches, bias, dark
uniform vec4 uSubject;  // position.xy, radius, angle
uniform vec2 uSubject2; // squash, variant

const float YOUNG_CLUSTER = 0.55;

/** Position relative to the subject, turned into its frame and flattened. 1 = its radius. */
vec2 toSubject(vec2 p) {
  vec2 g = p - uSubject.xy;
  float c = cos(uSubject.w);
  float s = sin(uSubject.w);
  return vec2(c * g.x + s * g.y, (-s * g.x + c * g.y) * uSubject2.x) / uSubject.z;
}

/** Signed distance across the galaxy's band. */
float acrossBand(vec2 p) {
  return dot(p, vec2(-sin(uSubject.w), cos(uSubject.w))) - uSubject.y;
}
