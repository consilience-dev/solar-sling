#include <relativity>
#include <blackhole/disc>
uniform vec3 uCenter;
uniform float uScale;
uniform vec3 uAxis;
uniform float uReach;
uniform float uFade;
uniform vec3 uCoreColor;
uniform vec3 uSheathColor;
in vec3 vJet;
in vec3 vRest;
out vec4 outColor;

const float JET_SPEED = 0.6;

void main() {
  vec3 observer = uRelBeta == 0.0 ? cameraPosition : uRelCamPos;
  vec3 toEye = isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
                              : normalize(observer - vRest);
  float y = vJet.y;
  float width = 0.2 + 0.27 * pow(y, 0.66);
  // The flow kinks a little, more with distance.
  vec4 wobble = textureLod(uGas, vec2(0.13, y * 0.021 - uClock * 0.05) + uSeedShift, 2.0);
  float x = (vJet.x + (wobble.g - 0.5) * 0.09 * y) / width;
  vec4 a = textureLod(uGas, vec2(x * 0.11 + 0.3 * vJet.z, y * 0.024 - uClock * 0.11) + uSeedShift, 0.5);
  vec4 c = textureLod(uGas, vec2(x * 0.05 + 0.7, y * 0.03 - uClock * 0.14) + uSeedShift.yx, 1.0);
  float core = exp(-x * x * 5.5);
  float sheath = exp(-x * x * 1.1);
  float edge = exp(-pow((abs(x) - 0.95) / 0.32, 2.0));
  float knots = 0.35 + 1.5 * smoothstep(0.45, 0.9, c.g) + 1.1 * a.a;
  float fall = exp(-1.7 * y / uReach) * (1.0 - smoothstep(0.7, 1.0, y / uReach)) / (0.7 + 0.1 * y);
  vec3 color = uCoreColor * core * knots * 3.4 +
               uSheathColor * (sheath * (0.25 + 0.8 * a.g) + edge * smoothstep(2.0, 9.0, y) * (0.15 + 1.2 * a.b * a.b));

  // Hidden behind the disc or the shadow where the straight line to the eye passes through them.
  vec3 p = uAxis * vJet.z * y;
  float hide = 1.0, behind = 0.0;
  float toward = dot(uAxis, toEye) * vJet.z;
  if (toward < 0.0) {
    float t = y / max(-toward, 1e-3);
    float r = length(p + toEye * t);
    hide = mix(0.12, 1.0, smoothstep(uOuter * 0.55, uOuter * 1.05, r));
    // Not at once, or a jet that leans to the eye is cut across where it passes the middle.
    behind = smoothstep(0.0, 1.8, -y * toward);
    hide = mix(1.0, hide, behind);
  }
  float b = length(p - toEye * dot(p, toEye));
  hide *= mix(1.0, smoothstep(2.4, 3.0, b), behind);
  hide *= smoothstep(1.1, 2.4, y);

  float across = length(cross(uAxis, toEye));
  float D = 1.0 / (1.25 * (1.0 - JET_SPEED * toward));
  float shipD = relDoppler(-toEye);
  vec3 lit = color * fall * hide * smoothstep(0.05, 0.3, across) * uFade * pow(D, 2.0 * uRelBeam);
  outColor = vec4(relSurface(lit, 12000.0, shipD), 0.0);
}
