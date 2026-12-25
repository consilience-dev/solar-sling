// A round box that holds the light behind one engine. Inside, lengths are in radii of the mouth.
in vec4 aAt;
uniform vec2 uSize; // how wide and how long
out vec3 vAt;
flat out vec3 vEye;
flat out float vSeed;

void main() {
  vec3 p = position * vec3(uSize.x, uSize.x, uSize.y);
  vAt = p;
  vEye = ((inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - aAt.xyz) / aAt.w;
  vSeed = aAt.x > 0.0 ? 1.0 : -1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt.xyz + p * aAt.w, 1.0);
}
