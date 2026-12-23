in vec4 aShade; // colour, place counted in dashes
out vec4 vShade;
out float vAway;

void main() {
  vShade = aShade;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vAway = length(view.xyz);
  gl_Position = projectionMatrix * view;
}
