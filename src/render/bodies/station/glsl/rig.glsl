// Moves the parts of a station. Everything is one mesh; `aData.y` says how a part turns.
uniform vec3 uTurn; // radians: body, ring, rotor
uniform float uLift; // radians the deck leans toward the camera
uniform vec3 uSignAt;
uniform vec2 uRotorAt;

vec3 turnY(vec3 p, float a) {
  float s = sin(a);
  float c = cos(a);
  return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}

vec3 rigVector(vec3 v, float rig) {
  if (rig < 0.5) return turnY(v, uTurn.x);
  if (rig < 1.5) return turnY(v, uTurn.y);
  if (rig < 2.5) return turnY(v, uTurn.z);
  if (rig > 3.5) v = turnY(v, uTurn.z);
  // Undo the lean, so the sign looks straight along the Transit view axis.
  float s = sin(uLift);
  float c = cos(uLift);
  return vec3(v.x, c * v.y + s * v.z, c * v.z - s * v.y);
}

vec3 rigPoint(vec3 p, float rig) {
  vec3 axis = vec3(uRotorAt.x, 0.0, uRotorAt.y);
  bool spins = (rig > 1.5 && rig < 2.5) || rig > 3.5;
  if (spins) p = turnY(p - axis, uTurn.z) + axis;
  if (rig < 1.5) return rigVector(p, rig);
  if (rig < 2.5) return p;
  return rigVector(p, 3.0) + uSignAt;
}
