// The sky as a black hole bends it, for someone who hangs still beside the hole. lens.ts puts this in front of the
// relativity chunk's own work, so that every sky shader sees a bent sky, and light-paths.ts fills the table.
uniform highp sampler2D uLensPaths;
uniform highp vec3 uLensAt;    // unit vector from the eye to the hole
uniform highp float uLensDark; // half the angle of the dark disc
uniform highp float uLensBlue; // how much bluer light from far away is there
uniform highp float uLensSecond; // 1 to draw stars where their second picture is

const highp float LENS_PI = 3.14159265;
const highp float LENS_MOST = 24.0; // times brighter that a star gets, at most

// Times brighter that the star last looked up is. Stars only: a glow is as bright as it was, and larger.
highp float lensGain = 1.0;

highp vec4 lensRead(highp float x, int row) {
  highp float at = clamp(x, 0.0, 1.0) * float(textureSize(uLensPaths, 0).x - 1);
  int i = int(at);
  return mix(texelFetch(uLensPaths, ivec2(i, row), 0),
             texelFetch(uLensPaths, ivec2(min(i + 1, textureSize(uLensPaths, 0).x - 1), row), 0), fract(at));
}

// The unit vector at `angle` from the hole, on the side of the hole on which `d` is.
highp vec3 lensTurn(highp vec3 d, highp float angle) {
  highp vec3 side = d - dot(d, uLensAt) * uLensAt;
  highp float size = length(side);
  return size < 1e-6 ? d : cos(angle) * uLensAt + sin(angle) * side / size;
}

highp float lensAngle(highp vec3 d) { return atan(length(cross(d, uLensAt)), dot(d, uLensAt)); }

// Where the light seen at `d` comes from.
highp vec3 lensSource(highp vec3 d) {
  highp float share = max(lensAngle(d) - uLensDark, 0.0) / (LENS_PI - uLensDark);
  return lensTurn(d, lensRead(pow(share, 1.0 / 3.0), 0).x);
}

// Where a star at `d` is seen.
highp vec3 lensSeen(highp vec3 d) {
  highp vec4 pictures = lensRead(lensAngle(d) / LENS_PI, 1);
  lensGain = min(mix(pictures.y, pictures.w, uLensSecond), LENS_MOST);
  return lensTurn(d, mix(pictures.x, -pictures.z, uLensSecond));
}
