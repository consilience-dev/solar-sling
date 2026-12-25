precision highp float;
precision highp int;
// A black hole with its gas and jets. Where a bent ray goes is looked up and not stepped (paths.glsl), so the whole
// picture costs a few dozen texture reads for a pixel of gas and four for a pixel of sky.
uniform mat4 uUnproject;    // clip space to directions, world axes
uniform mat3 uToLocal;      // world to the axes of the disc: z is its axis
uniform vec3 uEye;          // from the hole, local axes, horizon radii
uniform float uFarthest;    // the largest b there is from here
uniform float uTurn;        // 1 or -1: which way the gas goes round
uniform float uPixel;       // size of a pixel, rad
uniform vec3 uRing;         // light that went round the hole more than once
uniform vec2 uReach;        // the bending fades out between these angles from the hole, rad
#ifdef HIDES
uniform float uRadius;      // of the horizon, in the lengths of the scene
uniform mat4 uToClip;
#endif
in vec2 vAt;
out vec4 outColor;
#include <hole_paths>
#include <hole_gas>
#include <hole_jet>
#include <hole_sky>

vec3 gE1, gE2;
vec3 placeAt(Path path, float phi) {
  return (cos(phi) * gE1 + sin(phi) * gE2) / max(along(path, phi), 0.004);
}

// The disc where the ray goes through its plane, `middle` from the eye. `tilt` is the sine of the angle between planes.
void crossDisc(Path path, float middle, float tilt, float end, float foot, int pieces, inout vec3 light, inout float through) {
  float half1 = tilt > 2.8 * uGas.z ? asin(2.8 * uGas.z / tilt) : 0.5 * PI;
  vec2 inside = insideOf(path);
  float a = max(middle - half1, inside.x), b = min(min(middle + half1, inside.y), end - 1e-3);
  if (b <= a) return;
  vec3 p = placeAt(path, a);
  for (int i = 1; i <= pieces; i++) {
    vec3 q = placeAt(path, a + (b - a) * float(i) / float(pieces));
    vec4 gas = gasBetween(p, q, uTurn, foot);
    light += through * gas.rgb;
    through *= 1.0 - gas.a;
    p = q;
  }
}

void meetJet(Path path, float phi, float end, inout vec3 light, float through) {
  if (uJets <= 0.0 || phi <= 0.0 || phi >= end) return;
  vec3 p = placeAt(path, phi);
  vec3 dir = placeAt(path, phi + 0.02) - placeAt(path, phi - 0.02);
  light += through * jetAt(p, normalize(dir), length(p - uEye) * uPixel);
}

void main() {
  vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
  vec3 apparent = normalize(far.xyz / far.w);
  vec3 d = uToLocal * apparent;
  float away = length(uEye);
  gE1 = uEye / away;
  float facing = -dot(d, gE1);
  vec3 side = d + facing * gE1;
  float sine = max(length(side), 1e-5);
  gE2 = side / sine;
  float b = clamp(sine * uFarthest, 0.02, uFarthest);
  Path path = pathOf(b, atan(facing, sine));
  float end = endOf(path);

  vec3 light = vec3(0.0);
  float through = 1.0;
#ifdef GAS
  // The planes of the ray and of the disc meet in a line. The ray goes through it once each half turn.
  float tilt = length(vec2(gE1.z, gE2.z));
  float first = atan(-gE1.z, gE2.z);
  if (first <= 0.0) first += PI;
  // Seen edge on, gas is only as sharp as the pixel is there. The second picture of it is squeezed besides.
  float r1 = 1.0 / max(along(path, first), 0.03), r2 = 1.0 / max(along(path, first + PI), 0.03);
  float foot1 = min(0.5 * fwidth(r1), 3.0), foot2 = min(0.5 * fwidth(r2), 3.0);
  meetJet(path, first - 0.5 * PI, end, light, through);
  crossDisc(path, first, tilt, end, foot1, PIECES, light, through);
  float thick = through < 0.5 ? length(placeAt(path, first) - uEye) : 0.0;
  meetJet(path, first + 0.5 * PI, end, light, through);
  crossDisc(path, first + PI, tilt, end, foot2, PIECES / 2, light, through);
  meetJet(path, first + 1.5 * PI, end, light, through);

#else
  const float thick = 0.0;
#endif
#ifdef HIDES
  // Thick gas and the dark disc hide what is farther away than they are. The bent sky lies behind everything.
  float hit = thick > 0.0 ? thick : isLost(path) ? away : 0.0;
  vec4 at = uToClip * vec4(cameraPosition + apparent * hit * uRadius, 1.0);
  gl_FragDepth = hit > 0.0 && at.w > 0.0 ? clamp(0.5 + 0.5 * at.z / at.w, 0.0, 1.0) : 1.0;
#endif

  // Light that went round more than once lies in a hair-thin ring at the edge of the shadow.
  float px = max(uFarthest * uPixel, 1e-5);
  float width = max(0.012, 0.8 * px);
  float ahead = step(0.0, facing);
  float off = (b - SHADOW - 0.4 * width) / width;
  light += ahead * through * uRing * exp(-off * off) * min(1.0, 0.02 / width);

  float open = mix(1.0, smoothstep(-0.7, 0.7, (b - SHADOW) / px), ahead);
  if (through * open > 0.002) {
    float angle = atan(sine, facing);
    float keep = 1.0 - smoothstep(uReach.x, uReach.y, angle);
    vec3 from = isLost(path) ? apparent : normalize((cos(end) * gE1 + sin(end) * gE2) * uToLocal);
    from = normalize(mix(apparent, from, keep));
    light += through * open * skyFrom(from, apparent);
  }
  outColor = vec4(light, 1.0);
}
