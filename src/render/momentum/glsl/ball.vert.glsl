out vec3 vUnit;
out vec3 vWorld;

void main() {
  vUnit = normalize(position);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
