// Light paths by table: paths.ts makes them and explains them. Lengths are in horizon radii.
uniform sampler2D uCurves;
uniform sampler2D uEyeRow;
const float SHADOW = 2.5980762;
const float PI = 3.14159265;

#ifdef PAIR
// The eye stands somewhere else for each ray, so there is a line of numbers for every distance.
float gLine;
void standAt(float distance) { gLine = min(LEAST_DISTANCE / distance, 0.99999) * float(LINES - 1); }
vec4 eyeNumbers(int at) {
  int line = int(gLine);
  return mix(texelFetch(uEyeRow, ivec2(at, line), 0), texelFetch(uEyeRow, ivec2(at, line + 1), 0), gLine - float(line));
}
#else
vec4 eyeNumbers(int at) { return texelFetch(uEyeRow, ivec2(at, 0), 0); }
#endif

struct Path {
  float b;
  float passes;   // 1 for light that comes by, 0 for light that falls in or comes out of a fall
  float row;      // in the rows of its own side
  float whole;
  float from;     // where on the path the eye stands: psi = way * phi - from for light that passes
  float way;      // 1, or -1 for light that is followed back out
  float near;     // psi at which it crosses the outer edge of the gas
};

// `inward` is a quarter turn less the angle between the ray and the way to the hole.
Path pathOf(float b, float inward) {
  Path p;
  p.b = b;
  p.passes = step(SHADOW, b);
  float x = p.passes > 0.5 ? 1.0 - SHADOW / b : 1.0 - b / SHADOW;
  p.row = (float(ROWS) - 1.0) * sqrt(sqrt(clamp(x, 0.0, 1.0)));
  // The numbers of a row change too fast for the graphics card's own coarse blending.
  float below = min(floor(p.row), float(ROWS) - 2.0);
  int at = int(below) + (p.passes > 0.5 ? 0 : ROWS);
  vec4 eye = mix(eyeNumbers(at), eyeNumbers(at + 1), p.row - below);
  p.whole = eye.x;
  p.near = eye.z;
  if (p.passes > 0.5) {
    p.way = 1.0;
    p.from = inward * eye.y;
  } else {
    p.way = inward < 0.0 ? -1.0 : 1.0;
    p.from = -(0.5 * PI - abs(inward) + eye.y);
  }
  return p;
}

// 1 / r after an angle phi from the eye, 0 beyond the end.
float along(Path p, float phi) {
  float psi = p.way * phi - p.from;
  float t = p.passes > 0.5 ? abs(psi) / p.whole : psi / p.whole;
  float y = (p.row + 0.5 + (p.passes > 0.5 ? 0.0 : float(ROWS))) / float(2 * ROWS);
  float u = textureLod(uCurves, vec2((clamp(t, 0.0, 1.0) * (float(COLUMNS) - 1.0) + 0.5) / float(COLUMNS), y), 0.0).r;
  if (p.passes > 0.5) return t >= 1.0 ? 0.0 : u / p.b;
  return t <= 0.0 ? 0.0 : t >= 1.0 ? 1.0 : u;
}

// The angle from the eye to the far end of the path: the sky, or the horizon.
float endOf(Path p) {
  if (p.passes > 0.5) return p.whole + p.from;
  return p.way > 0.0 ? p.whole + p.from : -p.from;
}

bool isLost(Path p) { return p.passes < 0.5 && p.way > 0.0; }

// The stretch of phi within the outer edge of the gas.
vec2 insideOf(Path p) {
  if (p.passes > 0.5) return p.near > 0.0 ? vec2(max(p.from - p.near, 0.0), p.from + p.near) : vec2(1.0, 0.0);
  return p.way > 0.0 ? vec2(max(p.near + p.from, 0.0), p.whole + p.from) : vec2(0.0, -p.from - p.near);
}
