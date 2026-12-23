// Painted test sky for the black hole shots: marbled clouds and stars, by direction.
#include <noise>
#include <relativity>
uniform mat4 uFromScreen;
uniform vec3 uEye;
uniform vec3 uSkyA;
uniform vec3 uSkyB;
uniform vec3 uSkyC;
uniform float uClouds;

float skyStars(vec3 d, float cells, float rare, float size) {
  vec3 q = d * cells;
  vec3 cell = floor(q);
  float dist = length(fract(q) - 0.25 - 0.5 * hash33(cell));
  float on = step(rare, hash31(cell + 5.3));
  return on * exp(-dist * dist / (size * size)) * (0.25 + hash31(cell + 1.9));
}

vec3 paintedSky(vec3 d) {
  vec3 p = domainWarp(d * 1.5 + 4.2, 0.9, 3);
  float cloud = fbm(p * 1.3, 5);
  float ribbon = ridgedFbm(p * 1.1 + 7.0, 4);
  float mask = smoothstep(0.42, 0.72, cloud);
  vec3 c = mix(vec3(0.0016, 0.0014, 0.01), uSkyA * 0.05, smoothstep(0.2, 0.6, cloud));
  if (uRelBeta > 0.0) {
    float D = relDoppler(d);
    c += uClouds * mask * (0.1 * relLine(656.3, D) + 0.05 * relLine(500.7, D) +
         ribbon * (0.12 * relLine(930.0, D) + 0.1 * relLine(1282.0, D) + 0.05 * relLine(1875.0, D)));
  } else c += uClouds * (uSkyA * mask * 0.10 + uSkyB * mask * ribbon * 0.28 + uSkyC * pow(ribbon, 4.0) * mask * 0.35);
  vec3 tint = mix(vec3(1.0, 0.7, 0.45), vec3(0.6, 0.78, 1.0), hash31(floor(d * 40.0)));
  c += tint * skyStars(d, 95.0, 0.72, 0.09) * 0.5;
  c += tint * skyStars(d, 42.0, 0.86, 0.06) * 2.6;
  c += tint * skyStars(d, 15.0, 0.93, 0.035) * 14.0;
  return c;
}

void main() {
  vec4 far = uFromScreen * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 apparent = normalize(far.xyz / far.w - uEye);
  vec3 c = paintedSky(relUnaberrate(apparent));
  outColor = vec4(c, 1.0);
}
