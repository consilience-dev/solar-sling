precision highp float;
precision highp int;

uniform vec3 uToMiddle;
uniform mat3 uToGround; // world to the ground's own axes, pole on +z
uniform float uPixel;   // angle of a pixel
uniform vec3 uSeed;
uniform vec3 uTints[5];
uniform vec3 uNight;
uniform float uClock;

#include <relativity>
#include <world_noise>
#include <world_air>

struct Ground {
  vec3 color;
  vec3 slope;  // of its height, in the ground's axes
  float gloss; // 0 to 1, a mirror for the sun
  vec3 glow;   // light of its own
};
#include <world_look>

in vec3 vRay;
in float vDoppler;
out vec4 outColor;

void main() {
  vec3 ray = normalize(vRay);
  float middle = dot(uToMiddle, ray);
  vec3 off = ray * middle - uToMiddle;
  float b = length(off);
  float pixel = middle * uPixel;
  float cover = clamp((1.0 - b) / pixel + 0.5, 0.0, 1.0) * min(1.0, 3.1416 / (pixel * pixel));
  if (cover <= 0.0) discard;
  float deep = sqrt(max(1.0 - b * b, 0.0));
  float way = middle - deep;
  vec3 n = normalize(off - ray * deep);
  float mu = max(dot(n, -ray), 0.0);
  float foot = way * uPixel / pow(max(mu, 0.03), 0.7);

  vec3 p = uToGround * n;
  Ground g = lookGround(p, foot);
  float high = dot(n, uSunDir);
  vec3 sun = waSun(high);
  vec3 bent = normalize(n - (g.slope - dot(g.slope, p) * p) * uToGround);
  float lit = clamp(dot(bent, uSunDir), 0.0, 1.0);
  vec3 toEye = -ray;

#ifdef HAS_CLOUDS
  // The clouds float above the ground, so they slide over it as the eye moves and throw their shadow beside them.
  float shell = 1.0 + CLOUD_HEIGHT;
  vec3 up = normalize(off - ray * sqrt(max(shell * shell - b * b, 0.0)));
  vec3 q = uToGround * up;
  vec4 cloud = lookCloud(q, foot);
  vec3 aside = uToGround * (uSunDir - high * n) * CLOUD_HEIGHT / max(high, 0.18);
  float shade = lookCloud(normalize(p + aside), max(foot, 0.0012)).x;
  sun *= 1.0 - 0.62 * shade * smoothstep(0.0, 0.2, high);
#endif

  vec3 color = g.color * (sun * lit + uNight);
  vec3 halfway = normalize(uSunDir + toEye);
  float glint = clamp(dot(normalize(mix(n, bent, 0.5)), halfway), 0.0, 1.0);
  color += sun * g.gloss * (0.55 * pow(glint, 420.0) + 0.16 * pow(glint, 40.0)) * smoothstep(0.0, 0.1, high);
  color += g.glow * (1.0 - smoothstep(-0.12, 0.06, high));

#ifdef HAS_CLOUDS
  float over = dot(up, uSunDir);
  vec3 puff = normalize(up - (cloud.yzw - dot(cloud.yzw, q) * q) * uToGround);
  float face = clamp(dot(puff, uSunDir), 0.0, 1.0);
  vec3 white = CLOUD_COLOR * (waSun(over) * (0.18 + 0.82 * face) + uNight * 1.6);
  color = mix(color, white, cloud.x);
#endif

  float air = uAir.x * waMass(mu);
  vec3 through = exp(-uAirColor * air);
  color = color * through + waGlow(toEye, high) * uAirColor * (1.0 - exp(-air)) * AIR_LIGHT;
  if (uRelBeta > 0.0) color = relSurface(color, 5800.0, vDoppler);
  outColor = vec4(color * cover, cover);
}
