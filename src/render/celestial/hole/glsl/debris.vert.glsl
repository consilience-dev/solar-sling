// Rocks and a moon that go round a black hole outside its gas. They are where gravity has them at this moment, and the
// ones behind the hole are seen where its bent light shows them.
uniform vec3 uHole;
uniform float uRadius;
uniform mat3 uToWorld;     // axes of the disc to world
uniform float uClock;
uniform float uRate;       // rad/s of a body at one horizon radius
uniform float uTurn;
in vec4 aOrbit;            // distance, where on the ring at the start, height, size, all in horizon radii
in vec4 aSpin;             // axis and speed of its own turning
out vec3 vNormal1;
out vec3 vPlace;
out vec3 vRock;
out float vSize;

vec3 turned(vec3 p, vec3 axis, float a) {
  return p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1.0 - cos(a));
}

void main() {
  float r = aOrbit.x;
  float a = aOrbit.y + uTurn * uRate * uClock / (r * sqrt(r));
  vec3 middle = uToWorld * vec3(r * cos(a), r * sin(a), aOrbit.z) * uRadius;
  vec3 eye = cameraPosition - uHole;
  float away = length(eye);
  vec3 ahead = -eye / away;
  float deep = dot(middle, ahead);
  float scale = 1.0;
  if (deep > 0.0) {
    // Behind: the plain formula for the brighter of its two pictures.
    vec3 off = middle - ahead * deep;
    float b = max(length(off), 1e-3);
    float total = away + deep;
    float ring2 = 2.0 * uRadius * deep * total / away;
    float seen = 0.5 * (b + sqrt(b * b + 4.0 * ring2 * away / total));
    middle += off / b * (seen - b);
    // Right behind the hole and its gas nothing of it is to be seen.
    scale = smoothstep(5.0, 7.0, seen * away / total / uRadius);
  }
  vec3 local = turned(position, aSpin.xyz, aSpin.w * uClock);
  vNormal1 = turned(normal, aSpin.xyz, aSpin.w * uClock);
  vRock = position;
  vSize = aOrbit.w;
  vPlace = middle + local * aOrbit.w * uRadius * scale;
  gl_Position = projectionMatrix * viewMatrix * vec4(uHole + vPlace, 1.0);
}
