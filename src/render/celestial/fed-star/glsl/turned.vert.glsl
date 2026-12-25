// The parts of a fed star's surroundings, in the axes of its whirlpool: y is the axis.
in vec2 aAt; // along the part and across it, or which layer it is
out vec3 vAt;
out vec2 vPart;
out vec3 vEye; // to the eye, in the same axes
out vec3 vFace;

void main() {
  vAt = position;
  vPart = aAt;
  vFace = normal;
  vec4 world = modelMatrix * vec4(position, 1.0);
  // The part is only turned and moved, so its turn undoes itself the other way round.
  vEye = (cameraPosition - world.xyz) * mat3(modelMatrix);
  gl_Position = projectionMatrix * viewMatrix * world;
}
