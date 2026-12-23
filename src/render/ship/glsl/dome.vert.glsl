out vec3 vWorld;
out vec3 vNormal;
out vec3 vObj;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * normal;
  vObj = position;
  gl_Position = projectionMatrix * viewMatrix * world;
}
