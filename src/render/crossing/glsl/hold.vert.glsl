in float aRound; // round the ring in turns, or -1 on an arm
out float vRound;
out vec3 vNormalW;
out vec3 vWorld;
void main() {
  vRound = aRound;
  vec4 at = modelMatrix * vec4(position, 1.0);
  vWorld = at.xyz;
  vNormalW = transpose(inverse(mat3(modelMatrix))) * normal;
  gl_Position = projectionMatrix * viewMatrix * at;
}
