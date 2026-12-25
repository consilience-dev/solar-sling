// HDR scene + bloom -> exposure, vignette, AgX, saturation, lift. Writes display-referred sRGB values in half float.
in vec2 vUv;
out vec4 outColor;

#include <grade>

void main() { outColor = vec4(grade(splitLight(tHdr, vUv).rgb + bloomLight(vUv), vUv), 1.0); }
