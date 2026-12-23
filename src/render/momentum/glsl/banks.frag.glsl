uniform float uGain;
in vec3 vLight;
out vec4 outColor;
void main() { outColor = vec4(vLight * uGain, 1.0); }
