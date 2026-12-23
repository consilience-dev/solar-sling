in vec4 aPlace; // middle, and half its size, in the world
in vec4 aLight; // premultiplied light, and its shape: 0 a soft spot, up to 1 a ring this thin
out vec2 vAt;
flat out vec4 vLight;

void main() {
  vAt = position.xy;
  vLight = aLight;
  vec4 middle = viewMatrix * vec4(aPlace.xyz, 1.0);
  middle.xy += position.xy * aPlace.w;
  gl_Position = projectionMatrix * middle;
}
