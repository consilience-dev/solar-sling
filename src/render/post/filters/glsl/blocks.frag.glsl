// Nearest-neighbour upscale by a whole number.
uniform sampler2D tBlocks;
uniform int uBlock;
out vec4 outColor;

void main() { outColor = vec4(texelFetch(tBlocks, ivec2(gl_FragCoord.xy) / uBlock, 0).rgb, 1.0); }
