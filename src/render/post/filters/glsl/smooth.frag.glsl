// One direction of a Gaussian over the tensor. A wide blur gives long, calm strokes.
uniform sampler2D tTensor;
uniform vec2 uAxis; // one texel along the blur direction, in uv
uniform float uSigma; // texels
in vec2 vUv;
out vec4 outColor;

void main() {
  vec3 sum = textureLod(tTensor, vUv, 0.0).rgb;
  float weight = 1.0;
  int count = int(ceil(2.5 * uSigma));
  for (int i = 1; i <= count; i++) {
    float d = float(i);
    float w = exp(-0.5 * d * d / (uSigma * uSigma));
    sum += w * (textureLod(tTensor, vUv + d * uAxis, 0.0).rgb + textureLod(tTensor, vUv - d * uAxis, 0.0).rgb);
    weight += 2.0 * w;
  }
  outColor = vec4(sum / weight, 1.0);
}
