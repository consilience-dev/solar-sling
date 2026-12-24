uniform mat3 uEyeAxes;
uniform vec2 uHalf;     // tangents of half the picture's width and height
out vec3 vRay;
void main() {
  vRay = uEyeAxes * vec3(position.xy * uHalf, -1.0);
  gl_Position = vec4(position.xy, 0.99999, 1.0);
}
