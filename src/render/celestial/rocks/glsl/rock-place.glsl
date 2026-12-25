// Where a corner of the net of a rock is. Every rock of the field is drawn from the same nets, and its shape is read
// from a picture. As a rock comes nearer its net gets finer, and the new corners start on the lines of the old net and
// move out from there, so that nothing jumps.
#include <rock-face>
uniform highp sampler2DArray uCorners;
uniform highp sampler2D uRocks; // three texels for each: place and size; turn; which shape, a number of its own, how bright, and whether marks are on it
uniform vec3 uStretch[SHAPES];
uniform int uFirst;             // number of the first of these shapes
uniform int uStep;              // corners of the finest net for each one of this net
uniform float uFine;            // parts of the finest net along a face
#ifdef GROUND
in vec4 aSquare;                // a piece of a face: which one, its corner, and corners of the finest net for each one
uniform float uReach;           // how far the finest net goes, m
uniform vec3 uEye;
#endif
in vec2 aRock;                  // which rock, and how far on the way to the next coarser net it is
struct Corner { vec3 own; vec3 world; vec2 at; int layer; int shape; vec4 place; vec4 turn; vec2 more; float isMarked; };

vec3 turned(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 cornerAt(ivec2 c, int layer, int face, vec3 stretch) {
  return faceWay(face, vec2(c) / uFine * 2.0 - 1.0) * texelFetch(uCorners, ivec3(c, layer), 0).r * stretch;
}
Corner corner() {
  Corner o;
  int row = int(aRock.x);
  ivec2 t = ivec2((row % ROW) * 3, row / ROW);
  o.place = texelFetch(uRocks, t, 0);
  o.turn = texelFetch(uRocks, t + ivec2(1, 0), 0);
  vec4 more = texelFetch(uRocks, t + ivec2(2, 0), 0);
  o.shape = int(more.x) - uFirst;
  o.more = more.yz;
  o.isMarked = more.w;
  vec3 stretch = uStretch[o.shape];
#ifdef GROUND
  int face = int(aSquare.x), by = int(aSquare.w);
  ivec2 c = ivec2(position.xy), odd = c & 1, from = ivec2(aSquare.yz);
#else
  int face = int(position.z), by = uStep;
  ivec2 c = ivec2(position.xy), odd = c & 1, from = ivec2(0);
#endif
  o.layer = o.shape * 6 + face;
  o.own = cornerAt(from + c * by, o.layer, face, stretch);
  float on = aRock.y;
#ifdef GROUND
  float far = distance(o.place.xyz + turned(o.own * o.place.w, o.turn), uEye) / (uReach * aSquare.w);
  on = smoothstep(0.86, 0.985, far);
#endif
  if (on > 0.0 && odd != ivec2(0)) {
    vec3 line = 0.5 * (cornerAt(from + (c - odd) * by, o.layer, face, stretch) + cornerAt(from + (c + odd) * by, o.layer, face, stretch));
    o.own = mix(o.own, line, on);
  }
  o.at = vec2(from + c * by) / uFine * 2.0 - 1.0;
  o.world = o.place.xyz + turned(o.own * o.place.w, o.turn);
  return o;
}
