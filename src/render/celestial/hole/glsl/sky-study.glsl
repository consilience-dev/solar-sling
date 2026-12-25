// The sky of the pictures: stars as points, worked out for each pixel so that the bending draws them out into arcs and
// never blurs them, and a veil behind them from a painted cube.
uniform samplerCube uVeilSky;
#include <study_noise>

vec3 starsAt(vec3 d, float freq, float share, float size, float pixel) {
  // A star is never smaller than a pixel, and then as much dimmer.
  float least = 0.42 * pixel * freq;
  float s = max(size, least);
  return stars(d, freq, share, s) * (size * size) / (s * s);
}

vec3 skyFrom(vec3 d, vec3 apparent) {
  vec4 veil = textureLod(uVeilSky, vec3(-d.x, d.yz), 0.0);
  // A star right behind the hole would be drawn out into one great circle, which looks like a flaw of the picture.
  float beside = smoothstep(0.03, 0.12, length(cross(uToLocal * d, normalize(uEye))));
  return veil.rgb + beside * (starsAt(d, 170.0, 0.05, 0.07, uPixel) * 0.6 + starsAt(d, 420.0, 0.16 * veil.a, 0.12, uPixel) * 0.14 +
         starsAt(d, 45.0, 0.07, 0.03, uPixel) * 2.5);
}
