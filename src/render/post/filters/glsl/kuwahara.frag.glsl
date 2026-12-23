// Anisotropic Kuwahara filter with polynomial sector weights (Kyprianidis et al. 2010).
// An ellipse along the flow is split into 8 overlapping sectors. The calmest sectors win, which
// flattens texture into dabs of one colour while edges stay where they are.
uniform sampler2D tBase;
uniform sampler2D tTensor;
uniform vec2 uTexel;
uniform float uRadius; // pixels
uniform float uSpacing; // pixels between samples
uniform float uStretch; // how much a clear direction elongates the brush
uniform float uSharpness;
uniform vec4 uRest;
in vec2 vUv;
out vec4 outColor;

#include <flow>

const float SECTOR_ANGLE = 1.5 * PI / 8.0;

void main() {
  vec4 tensor = textureLod(tTensor, vUv, 0.0);
  vec3 centre = textureLod(tBase, vUv, 0.0).rgb;
  Flow flow = flowFrom(tensor.rgb, gl_FragCoord.xy, uRest);
  float radius = uRadius * flow.loose;
  if (radius < 1.0) {
    outColor = vec4(centre, 1.0);
    return;
  }
  float stretch = 1.0 + uStretch * flow.strength;
  vec2 axes = radius * vec2(stretch, 1.0 / stretch);
  vec2 along = flow.along;
  vec2 across = vec2(-along.y, along.x);

  float overlap = 2.0 * uSpacing / uRadius;
  float envelope = (overlap + cos(SECTOR_ANGLE)) / (sin(SECTOR_ANGLE) * sin(SECTOR_ANGLE));
  vec4 mean[8];
  vec3 square[8];
  for (int k = 0; k < 8; k++) {
    mean[k] = vec4(centre, 1.0) / 8.0;
    square[k] = centre * centre / 8.0;
  }

  // Sample grid aligned with the ellipse. Each step also visits the mirrored point, where the sectors swap sides.
  ivec2 reach = ivec2(axes / uSpacing);
  for (int j = 0; j <= reach.y; j++) {
    for (int i = -reach.x; i <= reach.x; i++) {
      if (j == 0 && i <= 0) continue;
      vec2 grid = uSpacing * vec2(i, j);
      vec2 disk = grid / axes;
      float d2 = dot(disk, disk);
      if (d2 > 1.0) continue;

      vec2 diag = 0.70710678 * vec2(disk.x - disk.y, disk.x + disk.y);
      vec2 a = overlap - envelope * disk * disk;
      vec2 b = overlap - envelope * diag * diag;
      float w[8];
      w[0] = max(0.0, disk.y + a.x);
      w[2] = max(0.0, -disk.x + a.y);
      w[4] = max(0.0, -disk.y + a.x);
      w[6] = max(0.0, disk.x + a.y);
      w[1] = max(0.0, diag.y + b.x);
      w[3] = max(0.0, -diag.x + b.y);
      w[5] = max(0.0, -diag.y + b.x);
      w[7] = max(0.0, diag.x + b.y);
      float total = 0.0;
      for (int k = 0; k < 8; k++) {
        w[k] *= w[k];
        total += w[k];
      }
      float falloff = exp(-PI * d2) / max(total, 1e-5);

      vec2 offset = (grid.x * along + grid.y * across) * uTexel;
      vec3 p = textureLod(tBase, vUv + offset, 0.0).rgb;
      vec3 q = textureLod(tBase, vUv - offset, 0.0).rgb;
      for (int k = 0; k < 8; k++) {
        float wp = w[k] * falloff;
        float wq = w[(k + 4) & 7] * falloff;
        mean[k] += vec4(p, 1.0) * wp + vec4(q, 1.0) * wq;
        square[k] += p * p * wp + q * q * wq;
      }
    }
  }

  vec4 sum = vec4(0.0);
  for (int k = 0; k < 8; k++) {
    vec3 m = mean[k].rgb / mean[k].a;
    vec3 variance = abs(square[k] / mean[k].a - m * m);
    float calm = 1.0 / (1.0 + pow(uSharpness * (variance.r + variance.g + variance.b), 4.0));
    sum += vec4(m, 1.0) * max(calm, 1e-6);
  }
  outColor = vec4(sum.rgb / sum.a, 1.0);
}
