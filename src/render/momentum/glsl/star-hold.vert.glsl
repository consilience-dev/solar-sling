// The light of a hold on a star. As a curve: a strip as wide on the screen near and far, along the line that hangs
// from the ship or along the field of the star. As a spot: a round glow, flat on the star or facing the camera.
uniform vec2 uPicture;
uniform float uPx;
#ifdef FIELD
uniform vec3 uMiddle;
uniform vec3 uAxis;
uniform vec3 uOut; // from the axis to the ship, square to the axis
uniform float uWide; // where this line of the field crosses the magnetic equator
uniform vec2 uFromTo; // magnetic latitudes, rad
#endif
#ifdef LINE
const float HALF_TURN = 3.14159265359;
uniform vec3 uShip;
uniform vec3 uTrail; // to its knot behind
uniform vec3 uHang; // how deep it hangs in the middle
uniform vec3 uBend; // how far the way that the ship came bends by the knot
#endif
#ifdef SPOT
uniform vec3 uAt;
uniform vec3 uFace; // which way it lies, or 0 to face the camera
uniform float uSize;
#endif
out vec2 vAt;

#ifndef SPOT
vec3 at(float t) {
#ifdef FIELD
  float l = mix(uFromTo.x, uFromTo.y, t);
  float c = cos(l);
  return uMiddle + uWide * c * c * (c * uOut + sin(l) * uAxis);
#else
  // A half circle where it hangs as deep as half its way back.
  float s = 0.5 - 0.5 * cos(HALF_TURN * t);
  return uShip + uTrail * s + uHang * sin(HALF_TURN * t) + uBend * s * s;
#endif
}
#endif

void main() {
  mat4 all = projectionMatrix * viewMatrix;
#ifdef SPOT
  vAt = position.xy * 2.0;
  bool isFlat = dot(uFace, uFace) > 0.0;
  vec3 aside = isFlat ? normalize(cross(uFace, vec3(0.36, 0.48, 0.8))) : vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = isFlat ? cross(uFace, aside) : vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  gl_Position = all * vec4(uAt + uSize * (vAt.x * aside + vAt.y * up), 1.0);
#else
  vAt = vec2(position.x + 0.5, position.y * 2.0);
  vec4 p = all * vec4(at(vAt.x), 1.0);
  vec4 q = all * vec4(at(vAt.x + 0.01), 1.0);
  // Close to the camera's plane a direction on the screen means nothing.
  vec2 way = q.xy / max(q.w, 0.1) - p.xy / max(p.w, 0.1);
  way /= uPicture;
  way = dot(way, way) > 1e-8 ? normalize(way) : vec2(1.0, 0.0);
  p.xy += vec2(-way.y, way.x) * vAt.y * uPx * uPicture * p.w;
  gl_Position = p;
#endif
}
