// Fills one face of a cube map. vRay is the direction each texel stands for.
uniform mat3 uFace;
out vec3 vRay;
void main() {
  vRay = uFace * vec3(position.xy, 1.0);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
