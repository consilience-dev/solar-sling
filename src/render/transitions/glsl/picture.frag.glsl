precision highp float;
// Another view's picture, linear HDR, laid over this one.
uniform sampler2D tPicture;
uniform float uOpacity;
in vec2 vUv;
out vec4 outColor;
void main() {
  outColor = vec4(textureLod(tPicture, vUv, 0.0).rgb, uOpacity);
}
