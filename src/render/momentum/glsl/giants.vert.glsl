in vec4 aBody; // along the body in shares of its size, heat of the split, kind: 0 long, 1 split, 2 rubble; size
out vec3 vWorld;
out vec3 vSmooth;
out vec3 vLocal;
out vec4 vBody;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vSmooth = normalize(mat3(modelMatrix) * normal);
  vLocal = position / aBody.w;
  vBody = aBody;
  gl_Position = projectionMatrix * viewMatrix * world;
}
