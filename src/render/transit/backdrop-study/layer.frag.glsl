precision highp float;

uniform sampler2D tLayer;
uniform float uGain;
in vec2 vUv;
out vec4 outColor;

void main() {
  vec4 paint = texture(tLayer, vUv);
  outColor = vec4(paint.rgb * uGain, paint.a);
}
