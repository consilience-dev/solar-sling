uniform float uRadius;
out vec2 vUv;
void main() {
  vUv = position.xy;
  vec4 view = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  // Pulled toward the camera by one radius so the front of the bubble covers the ship.
  float pull = isOrthographic ? 1.0 : (length(view.xyz) - uRadius) / length(view.xyz);
  view.xyz *= pull;
  view.xy += position.xy * uRadius * pull;
  if (isOrthographic) view.z += uRadius;
  gl_Position = projectionMatrix * view;
}
