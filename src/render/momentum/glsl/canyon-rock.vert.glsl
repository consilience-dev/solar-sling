// The rock of a canyon is built in world axes, at the place where the model has it.
in vec3 aLight; // sun, sky, kind
out vec3 vWorld;
out vec3 vNormal;
out vec2 vLight;
flat out float vKind;

void main() {
  vWorld = position;
  vNormal = normal;
  vLight = aLight.xy;
  vKind = aLight.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
