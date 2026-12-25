// Lights of a gate that lie flat on its faces.
in vec3 aLamp; // kind, turn clockwise from the top, brightness
out vec3 vLamp;
out vec2 vAt;

void main() {
  vLamp = aLamp;
  vAt = uv;
  vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
