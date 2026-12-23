// The sky at rest, baked once per leg into a cube map.
// r = hydrogen gas, g = oxygen gas, b = unresolved starlight, a = dust that reflects starlight.
#include <common>
#include <noise>
uniform mat3 uFace;
uniform vec3 uSeed;
uniform float uBulge; // angular radius of the galactic bulge, rad
uniform float uStarDensity;
in vec2 vUv;
out vec4 outColor;

void main() {
  vec3 d = normalize(uFace * vec3(2.0 * vUv - 1.0, 1.0));
  vec3 q = d * 1.35 + uSeed;
  vec3 p = domainWarp(q, 0.85, 4);
  float body = fbm(p * 1.1, 5);
  float ribbon = ridgedFbm(p * 1.55 + 7.0, 5);
  float hollow = fbm(p * 0.8 + 21.0, 3);
  float broad = fbm(p * 0.62 + 43.0, 4);

  // The galactic plane is horizontal and the centre is straight ahead (-Z).
  float lat = d.y + 0.16 * (broad - 0.5);
  float plane = exp(-lat * lat * 3.2);
  float cover = mix(0.5, 1.0, plane);

  float hot = smoothstep(0.47, 0.62, hollow);
  float cloud = smoothstep(0.44, 0.76, body * cover + 0.12);
  float vein = pow(ribbon, 2.6);
  float hydrogen = cloud * (0.22 + 2.6 * vein) * (1.0 - 0.8 * hot);
  float oxygen = smoothstep(0.38, 0.72, body * cover + 0.1) * hot * (0.3 + 1.5 * vein);
  float haze = smoothstep(0.32, 0.8, broad) * (0.35 + 0.9 * body) * cover;

  float band = exp(-lat * lat * 34.0);
  float toCentre = acos(clamp(-d.z, -1.0, 1.0));
  float bulge = exp(-pow(length(vec2(toCentre, 1.6 * d.y)) / uBulge, 1.3) * 1.4);
  float lane = smoothstep(0.42, 0.68, ribbon + 0.25 * (body - 0.5)) * exp(-lat * lat * 130.0);
  float stars = (0.42 * band * (0.4 + 1.2 * body) + 3.4 * bulge * bulge + 0.7 * bulge) * (1.0 - 0.82 * lane) * (0.6 + uStarDensity);
  float shade = 1.0 - 0.55 * lane;
  outColor = vec4(hydrogen * shade, oxygen * shade, stars, haze);
}
