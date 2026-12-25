in vec3 aMount;
out vec2 vP;
flat out float vSeed;

void main() {
  vP = aMount.xy;
  vSeed = aMount.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
