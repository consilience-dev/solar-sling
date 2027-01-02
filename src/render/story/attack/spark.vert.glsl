// Bits that fly straight on for ever, as nothing slows them: each is worked out from the time it left.
in vec3 position; in vec3 iFrom, iGo; in vec4 iLife;
uniform mat4 viewMatrix, projectionMatrix; uniform sampler2D tDepth; uniform float uT, uPixel, uShutter; uniform vec2 uBits; uniform vec2 uRange; uniform vec3 uSun, uEye;
out vec2 vAt; out vec3 vLight;
void main() {
  float age = uT - iLife.x, life = iLife.y; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (age < 0.0 || age > life) return;
  float hot = step(0.0, iLife.w), seed = abs(iLife.w), k = age / life;
  // Another film shows fewer of them, and none that blink.
  if (fract(seed * 91.7 + iLife.x * 13.1) > uBits.x) return;
  vec3 at = iFrom + iGo * age, was = at - iGo * min(uShutter * hot + 0.002, age);
  vec4 a = viewMatrix * vec4(at, 1.0), b = viewMatrix * vec4(was, 1.0);
  if (a.z > -0.4 || b.z > -0.4) return;
  vec4 ca = projectionMatrix * a, cb = projectionMatrix * b; vec2 pa = ca.xy / ca.w, pb = cb.xy / cb.w;
  float z = textureLod(tDepth, pa * 0.5 + 0.5, 0.0).r, away = z >= 1.0 ? 1e6 : uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x));
  if (away < -a.z - 0.05) return;
  // Never thinner than a pixel: it gets dimmer instead.
  float ratio = projectionMatrix[1][1] / projectionMatrix[0][0]; float wide = iLife.z * projectionMatrix[1][1] / -a.z, least = 1.3 * uPixel;
  float dim = min(1.0, wide / least); dim *= mix(dim, 1.0, uBits.y); wide = max(wide, least); wide = min(wide, 0.006);
  vec2 way = (pa - pb) * vec2(ratio, 1.0); float l = length(way); vec2 u = l > 1e-5 ? way / l : vec2(1.0, 0.0), n = vec2(-u.y, u.x);
  vec2 p = mix(pb, pa, position.x * 0.5 + 0.5) * vec2(ratio, 1.0) + u * position.x * wide + n * position.y * wide;
  gl_Position = vec4(p / vec2(ratio, 1.0), 0.0, 1.0); vAt = position.xy;
  if (hot > 0.5) {
    float heat = pow(1.0 - k, 0.7) * (0.5 + 0.8 * seed); float spread = min(1.0, 3.5 * wide / (l + wide) + 0.35);
    vLight = mix(vec3(3.0, 0.35, 0.03), vec3(15.0, 8.0, 3.4), smoothstep(0.25, 1.0, heat)) * smoothstep(0.0, 0.25, heat) * dim * spread * 1.4;
  } else {
    // Ice turns and catches the sun now and then.
    float turn = pow(abs(sin(uT * (2.0 + 6.0 * seed) + seed * 40.0)), 18.0);
    vLight = vec3(0.9, 1.05, 1.3) * (0.12 + mix(0.25, 5.0 * turn, uBits.y)) * dim * smoothstep(0.0, 0.1, k) * smoothstep(1.0, 0.7, k);
  }
}
