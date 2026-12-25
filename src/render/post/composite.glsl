// HDR scene + bloom -> exposure, vignette, AgX, saturation, lift. Writes display-referred sRGB values, 0 to 1.
in vec2 vUv;
out vec4 outColor;

#include <grade>

void main() { outColor = vec4(grade(splitLight(tHdr, vUv).rgb + bloomLight(vUv), vUv), 1.0); }
