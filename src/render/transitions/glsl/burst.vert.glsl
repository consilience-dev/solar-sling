precision highp float;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uRadius;
in vec3 position;
out vec2 vP;
void main() {
  vP = position.xy;
  vec4 centre = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  centre.xy += position.xy * uRadius;
  gl_Position = projectionMatrix * centre;
}
