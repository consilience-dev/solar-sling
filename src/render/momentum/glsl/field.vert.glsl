out vec3 vUnit;
out vec3 vWorld;
out vec3 vNormal;

void main() {
  vUnit = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * (position / vec3(dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, modelMatrix[2].xyz))));
  gl_Position = projectionMatrix * viewMatrix * world;
}
