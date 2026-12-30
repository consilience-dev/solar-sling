// Lays the clouds, worked out at half the size, over the picture.
precision highp float;
#include <voyage-depth>
uniform sampler2D uClouds;
uniform highp sampler2D uCloudsAway;
uniform vec4 uDepth;
uniform float uBlur;
in vec2 vAt;
out vec4 outColor;
void main() {
  // The mean of four by four lies half a point up and to the right of its middle.
  vec2 at = vAt + 0.5 * step(3.5, uBlur) / vec2(textureSize(uClouds, 0));
  outColor = texture(uClouds, at);
  if (uBlur < 2.5) {
    // These were not made smooth yet: four looks round the spot hide the steps between their points.
    vec2 off = 0.5 / vec2(textureSize(uClouds, 0));
    outColor = 0.25 * (texture(uClouds, at - off) + texture(uClouds, at + off) + texture(uClouds, at + vec2(off.x, -off.y)) + texture(uClouds, at + vec2(-off.x, off.y)));
  }
  // Between the points by hand: many graphics cards cannot do it for numbers with so many digits.
  vec2 size = vec2(textureSize(uCloudsAway, 0));
  vec2 place = at * size - 0.5;
  ivec2 low = ivec2(floor(place));
  vec2 part = place - vec2(low);
  vec4 away = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    vec2 w = mix(1.0 - part, part, vec2(o));
    away += texelFetch(uCloudsAway, clamp(low + o, ivec2(0), ivec2(size) - 1), 0) * w.x * w.y;
  }
  if (outColor.a < 0.003 || away.w <= 0.0) discard;
  gl_FragDepth = clamp(0.5 + 0.5 * groundDepth(exp2(away.x / away.w), uDepth), 0.0, 1.0);
}
