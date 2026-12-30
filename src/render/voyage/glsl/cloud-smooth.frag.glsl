// Every four by four neighbours of the half-size clouds took a step of their own. This is their mean. Of clouds that did
// so two by two it takes three by three, the middle most: each of the four counts the same, and no square is seen.
precision highp float;
uniform sampler2D uClouds;
uniform highp sampler2D uCloudsAway;
uniform float uBlur;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAway;
void main() {
  ivec2 size = textureSize(uClouds, 0);
  int wide = int(uBlur);
  int count = wide * wide;
  ivec2 at = ivec2(gl_FragCoord.xy) - wide / 2;
  outColor = vec4(0.0);
  outAway = vec4(0.0);
  for (int i = 0; i < count; i++) {
    ivec2 p = clamp(at + ivec2(i % wide, i / wide), ivec2(0), size - 1);
    vec4 c = texelFetch(uClouds, p, 0);
    vec2 w = wide == 3 ? 2.0 - abs(vec2(i % 3, i / 3) - 1.0) : vec2(4.0 / float(wide));
    float share = w.x * w.y / 16.0;
    outColor += c * share;
    // What is hardly there says little about how far away the cloud is.
    outAway += texelFetch(uCloudsAway, p, 0) * c.a * share;
  }
}
