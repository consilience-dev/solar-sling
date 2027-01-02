// Shots that fly straight on, and the short flash where one starts or ends. What is seen of a shot is the hot stuff in it.
in vec3 position; in vec3 iFrom, iGo; in vec4 iLife;
uniform mat4 viewMatrix, projectionMatrix; uniform float uT, uPixel, uShutter;
out vec3 vAt; out float vNear; flat out vec2 vLook;
#ifdef SLIM
#define TRAIL 0.027
#else
#define TRAIL (iLife.w > 0.5 ? 0.034 : 0.021)
#endif
void main() {
  float age = uT - iLife.x, life = iLife.y; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vLook = vec2(iLife.w, 1.0);
  if (age < 0.0 || age > life) return;
  bool isFlash = iLife.w > 1.5; vec3 at = iFrom + iGo * age, was = iFrom + iGo * max(0.0, age - TRAIL);
  vec4 a = viewMatrix * vec4(at, 1.0), b = viewMatrix * vec4(was, 1.0); const float NEAR = -0.3;
  if (a.z > NEAR && b.z > NEAR) return;
  if (a.z > NEAR) a = mix(b, a, (NEAR - b.z) / (a.z - b.z)); if (b.z > NEAR) b = mix(a, b, (NEAR - a.z) / (b.z - a.z));
  float ratio = projectionMatrix[1][1] / projectionMatrix[0][0], lens = projectionMatrix[1][1], far = position.x > 0.0 ? -a.z : -b.z;
  vec4 ca = projectionMatrix * a, cb = projectionMatrix * b; vec2 pa = ca.xy / ca.w * vec2(ratio, 1.0), pb = cb.xy / cb.w * vec2(ratio, 1.0);
  // Never thinner than a few points of the picture: it gets dimmer instead. The light round it is wider than it is.
  float wide = iLife.z * lens / far * (isFlash ? 1.0 : 5.0), least = (isFlash ? 3.0 : 4.5) * uPixel; vLook.y = isFlash ? pow(1.0 - age / life, 2.0) : clamp(wide / least, 0.35, 1.0); wide = max(wide, least);
  vec2 way = pa - pb; float l = length(way); vec2 u = l > 1e-5 ? way / l : vec2(1.0, 0.0), n = vec2(-u.y, u.x);
  vec2 p = mix(pb, pa, position.x * 0.5 + 0.5) + u * position.x * wide + n * position.y * wide;
  gl_Position = vec4(p / vec2(ratio, 1.0), 0.0, 1.0); vNear = 1.0 / far; vAt = vec3(position.xy, l / (l + 2.0 * wide));
}
