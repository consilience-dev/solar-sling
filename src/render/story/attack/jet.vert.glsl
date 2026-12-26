// One long box round each jet.
in vec3 position; in vec4 iAt, iWay, iShape; in vec2 iLook;
uniform mat4 viewMatrix, projectionMatrix; uniform vec3 uEye;
out vec3 vAt; flat out vec3 vEye; flat out vec4 vShape; flat out vec3 vLook; flat out mat3 vFrame; flat out vec3 vMouth;
void main() {
  vec3 z = iWay.xyz, x = normalize(cross(abs(z.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), z)), y = cross(z, x);
  mat3 f = mat3(x, y, z); float wide = iShape.y + iShape.z * iShape.x;
  vec3 p = vec3(position.xy * wide, (position.z * 0.5 + 0.5) * iShape.x);
  vAt = p; vEye = (uEye - iAt.xyz) * f; vShape = iShape; vLook = vec3(iLook, iAt.w); vFrame = f; vMouth = vec3(iWay.w, 0.0, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(iAt.xyz + f * p, 1.0);
}
