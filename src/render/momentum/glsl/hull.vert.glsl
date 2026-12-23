// Pieces of hull are built in world axes, at the place where the model has them.
in vec4 aPlace;  // along, across, half length, half width, cu
in float aFrame; // 1 on the frame
out vec3 vWorld;
out vec3 vNormal;
out vec2 vPlace;
flat out vec2 vHalf;
flat out float vFrame;

void main() {
  vWorld = position;
  vNormal = normal;
  vPlace = aPlace.xy;
  vHalf = aPlace.zw;
  vFrame = aFrame;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
