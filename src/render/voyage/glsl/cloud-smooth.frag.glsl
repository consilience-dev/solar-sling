// Every four by four neighbours of the half-size clouds took a step of their own. This is their mean.
precision highp float;
uniform sampler2D uClouds;
uniform highp sampler2D uCloudsAway;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAway;
void main() {
  ivec2 size = textureSize(uClouds, 0);
  ivec2 at = ivec2(gl_FragCoord.xy) - 2;
  outColor = vec4(0.0);
  outAway = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    ivec2 p = clamp(at + ivec2(i & 3, i >> 2), ivec2(0), size - 1);
    vec4 c = texelFetch(uClouds, p, 0);
    outColor += c / 16.0;
    // What is hardly there says little about how far away the cloud is.
    outAway += texelFetch(uCloudsAway, p, 0) * c.a;
  }
}
