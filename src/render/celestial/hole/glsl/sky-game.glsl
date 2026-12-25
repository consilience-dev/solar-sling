// The sky of the flight: this frame's own picture of it where the light comes from inside the frame, and the painted cube
// of the whole sky at rest for all other light.
#include <relativity>
uniform sampler2D uSkyFrame;
uniform samplerCube uSkyRest;
uniform mat4 uToScreen;
const float FRAME_FADE = 0.8;
const float SKY_K = 6000.0;

vec3 skyFrom(vec3 d, vec3 apparent) {
  vec4 at = uToScreen * vec4(d, 0.0);
  vec2 rim = abs(at.xy) / max(at.w, 1e-4);
  float framed = at.w <= 0.0 ? 0.0 : 1.0 - smoothstep(FRAME_FADE, 1.0, max(rim.x, rim.y));
  vec3 light = vec3(0.0);
  if (framed < 1.0) {
    vec3 rest = relUnaberrate(d);
    light = relSurface(textureLod(uSkyRest, vec3(-rest.x, rest.yz), 0.0).rgb, SKY_K, relDopplerApparent(d));
  }
  if (framed > 0.0) light = mix(light, textureLod(uSkyFrame, 0.5 + 0.5 * at.xy / at.w, 0.0).rgb, framed);
  return light;
}
