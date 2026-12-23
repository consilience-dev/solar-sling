#include <relativity>
#include <station-rig>
in vec3 aAt;
in vec4 aToward; // beam direction and length; length 0 marks a halo
in vec4 aGlow; // colour times strength, size
in float aRig;
out vec2 vUv;
out vec3 vColor;
out float vBeam;
out vec3 vRest;

void main() {
  vec3 at = (modelMatrix * vec4(rigPoint(aAt, aRig), 1.0)).xyz;
  float scale = length(modelMatrix[0].xyz);
  vec3 toCam = isOrthographic
    ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
    : normalize(cameraPosition - at);
  vec3 p;
  vBeam = step(1e-4, aToward.w);
  float strength = 1.0;
  if (vBeam > 0.5) {
    vec3 dir = normalize(mat3(modelMatrix) * rigVector(aToward.xyz, aRig));
    vec3 side = cross(dir, toCam);
    float flatness = length(side);
    side /= max(flatness, 1e-3);
    float along = position.y * 0.5 + 0.5;
    p = at + (dir * along * aToward.w + side * position.x * aGlow.w * mix(0.12, 1.0, along)) * scale;
    // A beam pointing at the camera would collapse to a line, so it fades there.
    strength = smoothstep(0.1, 0.5, flatness);
  } else {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    p = at + (right * position.x + up * position.y) * aGlow.w * scale;
  }
  vUv = position.xy;
  vColor = aGlow.rgb * strength;
  vRest = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(p), 1.0);
}
