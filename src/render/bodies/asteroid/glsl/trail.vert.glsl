#include <relativity>
#include <burst-path>
in vec4 aTrail; // colour, 1 for a dust puff and 0 for a trail
out vec2 vUv;
out vec4 vColor;
out float vAge;
out vec3 vRest;
const float TRAIL_SECONDS = 0.5;

void main() {
  float age = burstAge();
  float t = age / max(aLaunch.w, 1e-3);
  bool alive = t >= 0.0 && t < 1.0;
  float puff = aTrail.w;
  vec3 head = burstPosition(age);
  vec3 toCam = isOrthographic
    ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
    : normalize(cameraPosition - head);
  vec3 p;
  if (puff > 0.5) {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    p = head + (right * position.x + up * position.y) * aSize * (0.5 + 1.6 * sqrt(max(t, 0.0)));
  } else {
    vec3 tail = burstPosition(age - TRAIL_SECONDS);
    vec3 side = cross(head - tail, toCam);
    side /= max(length(side), 1e-4);
    float along = position.y * 0.5 + 0.5;
    p = mix(tail, head, along) + side * position.x * aSize * mix(0.1, 0.85, along);
  }
  vUv = position.xy;
  vAge = t;
  vColor = aTrail;
  vRest = p;
  gl_Position = alive ? projectionMatrix * viewMatrix * vec4(relWorldPosition(p), 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
