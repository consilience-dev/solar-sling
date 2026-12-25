// Lays the ship over the stars, both at canvas size, where nothing of the world is in front of it.
uniform sampler2D tShip;
uniform highp sampler2D tShipDepth;
uniform highp sampler2D tWorldDepth;
uniform ivec2 uOrigin;     // canvas pixel of the ship picture's corner
uniform vec2 uCanvas;
uniform float uMiddle;     // depth of the ship's middle, for glass and glow with no hull behind it
out vec4 outColor;

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) - uOrigin;
  vec4 ship = texelFetch(tShip, at, 0);
  if (ship == vec4(0.0)) discard;
  // The nearest of the pixel and its neighbours: at the hull's edge the one sample of depth may be of what is beside it.
  ivec2 most = textureSize(tShipDepth, 0) - 1;
  float near = 1.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++)
      near = min(near, texelFetch(tShipDepth, clamp(at + ivec2(x, y), ivec2(0), most), 0).r);
  if (near == 1.0) near = uMiddle;
  // The world has fewer pixels. The share of the four around this one that lie behind the ship makes a soft edge.
  ivec2 size = textureSize(tWorldDepth, 0);
  vec2 w = gl_FragCoord.xy / uCanvas * vec2(size) - 0.5;
  ivec2 cell = ivec2(floor(w));
  vec2 f = w - vec2(cell);
  vec4 behind;
  for (int i = 0; i < 4; i++)
    behind[i] = step(near, texelFetch(tWorldDepth, clamp(cell + ivec2(i & 1, i >> 1), ivec2(0), size - 1), 0).r);
  outColor = ship * mix(mix(behind.x, behind.y, f.x), mix(behind.z, behind.w, f.x), f.y);
}
