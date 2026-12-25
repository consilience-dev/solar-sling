// Lights of a gate that lie flat on its faces.
#include <relativity>
in vec3 aLamp; // kind, turn clockwise from the top, brightness
out vec3 vLamp;
out vec2 vAt;
out float vShift;

void main() {
  vLamp = aLamp;
  vAt = uv;
  vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  vec3 world = (modelMatrix * p).xyz;
  vShift = relDoppler(normalize(world - uRelCamPos));
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world), 1.0);
}
