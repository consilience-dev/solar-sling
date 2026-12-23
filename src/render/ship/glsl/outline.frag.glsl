precision highp float;
in float vDome;
in vec3 vNormalView;
out vec4 outColor;
void main() {
  // Back faces only. Through the glass they are the far wall of the cabin, so they get a dusky glow there.
  float facing = abs(normalize(vNormalView).z);
  vec3 cabin = mix(vec3(0.03, 0.03, 0.12), vec3(0.09, 0.2, 0.34), smoothstep(0.3, 1.0, facing));
  outColor = vec4(mix(vec3(0.008, 0.006, 0.035), cabin, vDome * smoothstep(0.18, 0.4, facing)), 1.0);
}
