// A strip along the fire that turns to the camera all along its length.
uniform vec3 uFrom;
uniform vec3 uWay;
uniform float uLength;
uniform float uWide;
out vec2 vAt;       // along 0..1, across -1..1
out float vNear;    // distance to the camera
void main() {
  float s = position.x;
  vec3 at = uFrom + uWay * (uLength * s);
  vec3 eye = cameraPosition - at;
  vec3 side = cross(uWay, eye);
  side = normalize(dot(side, side) > 1e-6 ? side : vec3(1.0, 0.0, 0.0));
  float wide = uWide * (0.55 + 0.45 * smoothstep(0.0, 0.12, s) + 0.5 * s);
  vAt = vec2(s, position.y);
  vNear = length(eye);
  gl_Position = projectionMatrix * viewMatrix * vec4(at + side * position.y * wide, 1.0);
}
