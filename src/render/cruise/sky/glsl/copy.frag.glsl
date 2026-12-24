uniform sampler2D uSource;
uniform vec2 uShare; // of the source, for one pixel here. Where the map is smaller, a sample is the mean of its four
out vec4 outColor;
void main() { outColor = textureLod(uSource, gl_FragCoord.xy * uShare, 0.0); }
