// Lighting shared by the surface, the halo, the rings and the small-size disc.
// "Planet space" below means: planet centre at 0, planet radius 1, world orientation.

uniform vec3 uCenter;
uniform float uRadius;
uniform float uPixelRadius;
uniform vec3 uPalette[3];
uniform vec3 uAirColor;
uniform float uAtmosphere;
uniform vec3 uAxis;
uniform vec3 uLightDir[2];
uniform vec3 uLightColor[2];

const float PL_TERMINATOR = 0.15;
// Scene lights carry no temperature, so Doppler shifts assume sunlight.
const float PL_LIGHT_K = 5800.0;

vec3 plViewDir(vec3 restPos) {
  return isOrthographic ? normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))
                        : normalize(cameraPosition - restPos);
}

// 0 on the night side, 1 on the day side.
float plDay(float ndl) {
  return smoothstep(-PL_TERMINATOR, PL_TERMINATOR, ndl);
}

// Colour of the unlit hemisphere: the palette's dark tone pulled toward indigo, never black.
vec3 plNightTint() {
  return uPalette[0] * 0.062 + uPalette[1] * 0.006 + vec3(0.0020, 0.0025, 0.0090);
}

// Atmosphere glow toward the limb. `facing` = dot(normal, view).
vec3 plRim(vec3 n, float facing) {
  float edge = 1.0 - clamp(facing, 0.0, 1.0);
  float broad = edge * edge * edge;
  float thin = broad * broad * edge;
  vec3 light = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    light += uLightColor[i] * smoothstep(-0.30, 0.65, dot(n, uLightDir[i]));
  }
  float strength = 0.16 + uAtmosphere;
  return uAirColor * strength * (light * (0.55 * broad + 0.75 * thin) + 0.045 * broad);
}
