// Fills one face of a cube map. vRay is the direction each texel stands for.
uniform mat3 uFace;
uniform float uWide; // 1 = the face alone, more = with a border from the faces around it
out vec3 vRay;
void main() {
  vRay = uFace * vec3(position.xy * uWide, 1.0);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
