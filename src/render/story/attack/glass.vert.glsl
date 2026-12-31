// The new ring's heart: a ball of glass. It keeps its size; as it charges, the fire inside fills it.
out vec3 vAt; out vec3 vFrom;
void main() {
  vAt = normalize(position); vFrom = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz / length(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
