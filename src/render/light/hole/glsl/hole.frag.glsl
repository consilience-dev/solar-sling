// The dark disc of a black hole and the gas that glows round it, for a ship at any speed beside it. The bent sky is
// already in the picture (lens.glsl). The rays are those of light-paths.ts, followed only as far as they meet gas.
#include <common>
#include <relativity>
#include <blackhole/disc>
uniform vec3 uLensAt;
uniform float uLensDark;
uniform float uEye;       // from the eye to the middle of the hole, horizon radii
uniform float uPixel;     // size of a pixel in the middle of the picture, rad
uniform mat3 uToLocal;    // world axes to those of the gas, which lies in z = 0
in vec3 vRay;
out vec4 outColor;

const float STEP = 0.1;
const int STEPS = 90;
const int PICTURES = 3;         // of the gas: straight, over the hole, and once round
const float ONCE_ROUND = 20.0;  // how much smaller the pictures after the first are

float bend(float u) { return u * (1.5 * u - 1.0); }

float hermite(float a, float b, float da, float db, float t) {
  float s = 1.0 - t;
  return s * s * (1.0 + 2.0 * t) * a + t * t * (3.0 - 2.0 * t) * b + s * s * t * da - t * t * s * db;
}

vec4 gasAlong(vec3 d, float angle, float shipD) {
  float u = 1.0 / uEye;
  float w = u * sqrt(1.0 - u) * cos(angle) / max(sin(angle), 1e-5);
  // How near the ray would pass without the pull. Far outside the gas there is nothing to meet.
  float b = inversesqrt(max(w * w + u * u - u * u * u, 1e-6));
  if (uDiscGain <= 0.0 || b > uOuter * 1.3 + 1.0) return vec4(0.0);
  vec3 e1 = uToLocal * -uLensAt;
  vec3 e2 = uToLocal * normalize(d - dot(d, uLensAt) * uLensAt);
  float crossing = atan(-e1.z, e2.z);
  if (crossing <= 0.0) crossing += PI;
  vec4 gas = vec4(0.0);
  float phi = 0.0;
  int pictures = 0;
  for (int i = 0; i < STEPS && pictures < PICTURES; i++) {
    float k1 = bend(u);
    float k2 = bend(u + 0.5 * STEP * w);
    float k3 = bend(u + 0.5 * STEP * w + 0.25 * STEP * STEP * k1);
    float k4 = bend(u + STEP * w + 0.5 * STEP * STEP * k2);
    float un = u + STEP * w + STEP * STEP / 6.0 * (k1 + k2 + k3);
    float wn = w + STEP / 6.0 * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
    if (phi + STEP >= crossing) {
      float t = (crossing - phi) / STEP;
      float here = hermite(u, un, w * STEP, wn * STEP, t);
      if (here > 0.0 && here < 0.99) {
        vec3 er = cos(crossing) * e1 + sin(crossing) * e2;
        vec3 ea = -sin(crossing) * e1 + cos(crossing) * e2;
        vec3 dir = normalize(-mix(w, wn, t) / sqrt(1.0 - here) * er + here * ea);
        // The ship's speed makes what is ahead as much smaller as its light is bluer.
        gFootprint = uPixel * shipD * length(er / here - e1 * uEye);
        gas += (1.0 - gas.a) * thinDisc(1.0 / here, er, dir, shipD, pictures == 0 ? 1.0 : ONCE_ROUND);
      }
      crossing += PI;
      pictures++;
    }
    if (un <= 0.0 || un > 1.0) break;
    u = un;
    w = wn;
    phi += STEP;
  }
  return gas;
}

void main() {
  vec3 seen = normalize(vRay);
  vec3 d = relUnaberrate(seen);
  float angle = atan(length(cross(d, uLensAt)), dot(d, uLensAt));
  float shipD = relDopplerApparent(seen);
  float soft = max(uPixel * shipD, 1e-6);
  float dark = 1.0 - smoothstep(uLensDark - soft, uLensDark + soft, angle);
  vec4 gas = gasAlong(d, angle, shipD);
  outColor = vec4(min(gas.rgb, 200.0), max(gas.a, dark));
}
