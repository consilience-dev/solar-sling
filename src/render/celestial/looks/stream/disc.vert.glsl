in float aLayer;
uniform float uThick;
out vec3 vAt;      // in distances between the two, from the taker
out float vLayer;
out vec3 vWorld;

void main() {
  float r = length(position.xy);
  vAt = vec3(position.xy, aLayer * uThick * r);
  vLayer = aLayer;
  vec4 world = modelMatrix * vec4(vAt + vec3(1.0, 0.0, 0.0), 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
