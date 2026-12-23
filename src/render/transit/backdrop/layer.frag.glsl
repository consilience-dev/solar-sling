precision highp float;

uniform sampler2D tLayer;
in vec2 vUv;
out vec4 outColor;

void main() { outColor = texture(tLayer, vUv); }
