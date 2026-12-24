in vec3 aSpot;     // along (time of the fall), round (rad), which shell
in vec3 aSide;     // away from the middle of the stream
in float aAlong;  // share of the way that lies behind it
out float vAlong;
out vec3 vSpot;
out vec3 vSide;
out vec3 vWorld;

void main() {
  vSpot = aSpot;
  vAlong = aAlong;
  vSide = normalize(mat3(modelMatrix) * aSide);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
