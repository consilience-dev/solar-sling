#include <neutronstar/common>
uniform float uReach;
uniform float uProxyTan;
uniform float uBeamTan;
uniform float uStub;       // brightness and length of the part that is always drawn
uniform float uStubReach;
uniform float uLong;       // brightness of the full beam, 0 in the slingshot view
uniform float uLongReach;
uniform float uKnotSpeed;
uniform float uGlare;      // softens the flash when a beam points at the camera
uniform bool uInside;
in vec3 vRest;
in vec3 vLocal;
in vec3 vRay;
flat in float vSide;
out vec4 outColor;

const int STEPS = 14;
const float FAR = 1e4;

// x = light, y = how much of it is the hot core.
vec2 beamAt(vec3 p) {
  float z = max(abs(p.z), 0.5);
  float wide = z * uBeamTan;
  vec2 c = p.xy / wide;
  float r2 = dot(c, c);
  float core = exp(-26.0 * r2);
  float soft = exp(-2.4 * r2);
  // Knots stream outward and stretch as they go.
  float travel = 2.6 * log(z + 2.0) * 2.0 - uClock * uKnotSpeed;
  float knots = valueNoise(vec3(c * 1.3, travel + 40.0 * step(p.z, 0.0) + uSeed));
  float fine = valueNoise(vec3(c * 3.2, travel * 2.7 + 9.0));
  float gas = 0.22 + 2.1 * smoothstep(0.4, 0.8, knots) + 0.5 * fine * fine;
  float stub = uStub * pow(saturate1(1.0 - (z - 1.0) / (uStubReach - 1.0)), 1.4);
  float ahead = z / uLongReach;
  float far = uLong * pow(saturate1(1.0 - ahead), 1.6) / (1.0 + 2.0 * ahead) * gas;
  float light = (stub + far) * (soft + 1.6 * core) / wide * smoothstep(0.75, 1.15, z);
  return vec2(light, light * core / (core + 0.35 * soft));
}

void main() {
  if (gl_FrontFacing == uInside) discard;
  float dist = length(vRay);
  vec3 d = vRay / dist;
  // Where the ray is inside this beam's cone, measured from the fragment to keep precision.
  float c2 = 1.0 / (1.0 + uProxyTan * uProxyTan);
  float a = d.z * d.z - c2;
  float b = vLocal.z * d.z - c2 * dot(vLocal, d);
  float c = vLocal.z * vLocal.z - c2 * dot(vLocal, vLocal);
  float disc = b * b - a * c;
  if (disc <= 0.0) discard;
  a = abs(a) < 1e-5 ? 1e-5 : a;
  vec2 roots = (-b + vec2(-1.0, 1.0) * sqrt(disc)) / a;
  float t0 = min(roots.x, roots.y);
  float t1 = max(roots.x, roots.y);
  float facing = d.z * vSide;
  if (a > 0.0) {
    if (facing > 0.0) { t0 = t1; t1 = FAR; }
    else { t1 = t0; t0 = -FAR; }
  }
  // Between the star and the end of the beam.
  float towards = abs(facing) < 1e-5 ? 1e-5 : facing;
  vec2 slab = (vec2(0.7, uReach) - vLocal.z * vSide) / towards;
  t0 = max(max(t0, min(slab.x, slab.y)), -dist);
  t1 = min(t1, max(slab.x, slab.y));
  // The star hides what is behind it.
  float along = dot(vLocal, d);
  float hit = along * along - dot(vLocal, vLocal) + 1.0;
  if (hit > 0.0 && -along - sqrt(hit) > -dist) t1 = min(t1, -along - sqrt(hit));
  if (t1 <= t0) discard;

  vec2 sum = vec2(0.0);
  float dt = (t1 - t0) / float(STEPS);
  for (int i = 0; i < STEPS; i++) sum += beamAt(vLocal + d * (t0 + (float(i) + 0.5) * dt)) * dt;
  float light = sum.x / (1.0 + sum.x / uGlare);
  float white = saturate1(sum.y / max(sum.x, 1e-4));
  float z = abs(vLocal.z + d.z * 0.5 * (t0 + t1));
  vec3 color = mix(mix(uBlue, uTint, smoothstep(0.08, 0.6, z / uLongReach)), vec3(1.0), 0.5 * white * white);
  outColor = vec4(color * light * nsDoppler(nsRay(vRest)), 0.0);
}
