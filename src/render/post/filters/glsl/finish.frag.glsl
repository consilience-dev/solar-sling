// Turns the flattened picture into paint: strokes that drag colour sideways, relief that catches the light,
// darker paint at the edge of a dab, canvas weave. Points of light go back on top untouched.
uniform sampler2D tWorld;
uniform sampler2D tBase;
uniform sampler2D tPainted;
uniform sampler2D tTensor;
uniform sampler2D tBristle;
uniform vec2 uTexel;
uniform float uStrength;
uniform float uScale; // pixels per 1080p pixel
uniform vec4 uRest;
uniform vec2 uDrag; // broad strokes, hairs (pixels)
uniform vec2 uTone; // brightness change of broad strokes, hairs
uniform float uRelief;
uniform vec2 uEdge; // gain, limit
uniform vec2 uCanvas; // thread width (pixels), depth
in vec2 vUv;
out vec4 outColor;

#include <flow>

const vec2 LIGHT = vec2(-0.6, 0.8);

vec3 painted(vec2 uv) { return textureLod(tPainted, uv, 0.0).rgb; }
vec2 bristle(vec2 uv) { return textureLod(tBristle, uv, 0.0).rg; }

void main() {
  vec3 source = textureLod(tWorld, vUv, 0.0).rgb;
  Flow flow = flowFrom(textureLod(tTensor, vUv, 0.0).rgb, gl_FragCoord.xy, uRest);
  vec2 across = vec2(-flow.along.y, flow.along.x);

  vec2 height = bristle(vUv) * flow.loose;
  vec2 uv = vUv + across * dot(height, uDrag) * uTexel;
  vec3 c = painted(uv);

  vec2 e = uTexel * max(1.0, uScale);
  float gx = luminance3(painted(uv + vec2(e.x, 0.0)) - painted(uv - vec2(e.x, 0.0)));
  float gy = luminance3(painted(uv + vec2(0.0, e.y)) - painted(uv - vec2(0.0, e.y)));
  float edge = min(uEdge.x * length(vec2(gx, gy)), uEdge.y);

  vec2 side = across * uTexel * 2.0 * uScale;
  vec2 slope = bristle(vUv + side) - bristle(vUv - side);
  float light = -(slope.x + slope.y) * dot(across, LIGHT);

  vec2 thread = gl_FragCoord.xy * PI / uCanvas.x;
  float weave = sin(thread.x) * sin(thread.y);

  c *= 1.0 + flow.loose * (dot(height, uTone) + uRelief * light + uCanvas.y * weave - edge);
  c += source - textureLod(tBase, vUv, 0.0).rgb;
  outColor = vec4(mix(source, saturate3(c), uStrength), 1.0);
}
