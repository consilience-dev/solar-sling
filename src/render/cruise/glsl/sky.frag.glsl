#include <common>
#include <relativity>
uniform samplerCube uSky;
uniform vec3 uDeep;
uniform vec3 uDustDark;
uniform vec3 uDustLight;
uniform sampler2D uGas; // rows: hydrogen, oxygen, dust; columns: ln D
in vec3 vRay;
out vec4 outColor;

void main() {
  // Each pixel is a direction the crew sees, so undo the aberration to find what is really there.
  vec3 seen = normalize(vRay);
  vec3 rest = relUnaberrate(seen);
  float D = relDopplerApparent(seen);
  vec4 sky = texture(uSky, rest);

  vec3 color = STARLIGHT * REDDENING * sky.b * relBlackbody(STARLIGHT_K, D);
  vec3 dust = mix(uDustDark, uDustLight, smoothstep(0.25, 1.0, sky.a));
  color += DUST * sky.a * relSurface(dust, DUST_K, D);
  // Emission features from 122 nm to 11 microns. Whatever the speed, some of them are visible.
  float u = clamp((log(D) - GAS_MIN_LN) / (GAS_MAX_LN - GAS_MIN_LN), 0.0, 1.0);
  vec3 gas = sky.r * textureLod(uGas, vec2(u, 1.0 / 6.0), 0.0).rgb + sky.g * textureLod(uGas, vec2(u, 0.5), 0.0).rgb +
             sky.a * textureLod(uGas, vec2(u, 5.0 / 6.0), 0.0).rgb;
  color += GAS * gas * pow(D, 4.0 * uRelBeam - 2.4);
  // The darkest value of the display, not light from the scene, so it does not shift.
  outColor = vec4(color + uDeep * FLOOR, 1.0);
}
