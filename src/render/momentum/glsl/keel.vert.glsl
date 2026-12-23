in vec2 aUnit; // across the blade, -1 to 1 from edge to edge, and along it, -1 at the nose to 1 at the tail
in float aBlade;
out vec2 vUnit;
flat out float vBlade;
out vec3 vWorld;
out vec3 vNormal;

void main() {
  vUnit = aUnit;
  vBlade = aBlade;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * world;
}
