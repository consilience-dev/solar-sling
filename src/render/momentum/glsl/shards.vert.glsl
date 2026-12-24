in vec4 iPlace; // middle, size
in vec4 iTurn;  // axis and angle
in float iAge;  // 0 to 1
out vec3 vWorld;
out vec3 vNormal;
out vec3 vAt;
flat out float vInner;
flat out float vAge;

vec3 turned(vec3 p) {
  float c = cos(iTurn.w);
  return p * c + cross(iTurn.xyz, p) * sin(iTurn.w) + iTurn.xyz * dot(iTurn.xyz, p) * (1.0 - c);
}

void main() {
  // Squashed along its axis, so that no two look alike.
  vec3 flat_ = position - 0.45 * iTurn.xyz * dot(iTurn.xyz, position);
  vWorld = iPlace.xyz + turned(flat_) * iPlace.w;
  vNormal = turned(normal);
  vAge = iAge;
  vAt = position;
  // Every other face or so.
  vInner = step(0.0, sin(dot(normal, vec3(13.0, 27.0, 41.0)) + iTurn.x * 9.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
