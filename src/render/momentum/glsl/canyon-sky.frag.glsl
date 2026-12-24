#include <common>
#include <noise>
// The sky of Mars after sunrise: butterscotch dust, but blue round the sun, because the dust there is as fine as the
// waves of light. Its air is so thin that stars show overhead.
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uHaze;
uniform float uTime;
in vec3 vWay;
out vec4 outColor;

void main() {
  vec3 way = normalize(vWay);
  float up = way.y;
  float toSun = dot(way, normalize(uSun));
  float near = acos(clamp(toSun, -1.0, 1.0));
  float low = exp(-max(up, 0.0) * 5.0);
  vec3 c = mix(vec3(0.012, 0.014, 0.05), vec3(0.17, 0.085, 0.15), exp(-max(up, 0.0) * 2.2));
  c = mix(c, uHaze * (0.42 + 0.4 * smoothstep(-0.6, 1.0, toSun)), low * 0.9);
  // The blue round the sun, and the glare in it.
  c += vec3(0.16, 0.3, 0.52) * exp(-near * 3.4) * 0.95;
  c += vec3(0.75, 0.85, 1.0) * exp(-near * 11.0) * 1.3;
  c += vec3(1.0, 0.93, 0.85) * exp(-near * 45.0) * 5.0;
  c += vec3(26.0, 22.0, 18.0) * smoothstep(0.0125, 0.0095, near);

  // Streaks of ice cloud, high up, lit from below.
  if (up > 0.02) {
    vec2 p = way.xz / (up + 0.22);
    p = mat2(0.82, 0.57, -0.57, 0.82) * p;
    float streak = fbm(vec2(p.x * 0.9, p.y * 3.4) + 1.6 * fbm(p * 0.7 + 4.0, 2) + uTime * 0.004, 4);
    float cloud = smoothstep(0.5, 0.86, streak) * smoothstep(0.02, 0.22, up) * smoothstep(1.0, 0.45, up);
    c = mix(c, vec3(0.95, 0.55, 0.45) * 0.55 + vec3(0.3, 0.42, 0.6) * exp(-near * 1.8), cloud * 0.4);
  }

  // Stars, where the dust lets them through.
  vec3 cell = way * 130.0;
  vec3 id = floor(cell);
  float pick = hash31(id);
  if (pick > 0.975) {
    vec3 at = id + 0.5 + 0.35 * (hash33(id + 9.0) - 0.5);
    float off = length(cell - at);
    float light = smoothstep(0.22, 0.0, off) * pow((pick - 0.975) * 40.0, 3.0);
    c += vec3(0.85, 0.9, 1.0) * light * 1.7 * smoothstep(0.18, 0.7, up) * smoothstep(0.2, 1.1, near);
  }

  // Far mesas on the horizon, in the haze.
  float turn = atan(way.z, way.x);
  float height = 0.006 + 0.021 * smoothstep(0.45, 0.62, valueNoise(vec2(turn * 7.0, 3.0))) + 0.012 * smoothstep(0.5, 0.56, valueNoise(vec2(turn * 19.0, 8.0)));
  c = mix(c, uHaze * vec3(0.4, 0.34, 0.42) * (0.75 + 0.4 * toSun), 0.6 * smoothstep(0.0012, -0.0012, up - height));
  outColor = vec4(c, 1.0);
}
