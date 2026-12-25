#include <common>
in vec2 vP;
in vec4 vColor;
flat in vec2 vGlyph;
flat in float vPx;
out vec4 outColor;

float box(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float segment(vec2 p, vec2 a, vec2 b) {
  vec2 q = p - a;
  vec2 d = b - a;
  return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0));
}
float hexagon(vec2 p, float r) {
  p = abs(p);
  return max(p.x * 0.866 + p.y * 0.5, p.y) - r;
}
float line(float d, float w) { return abs(d) - w; }

float reticle(vec2 p, float spread) {
  vec2 q = abs(p) - (0.72 + 0.2 * spread);
  vec2 corner = vec2(max(q.x, q.y), min(q.x, q.y));
  float bracket = max(abs(corner.x) - 0.08, -corner.y - 0.36);
  float diamond = line(abs(p.x) + abs(p.y) - 0.24, 0.075);
  return min(bracket, diamond);
}
float droplet(vec2 p) {
  p.y += 0.22;
  float r = 0.52;
  float h = 1.08;
  p.x = abs(p.x);
  float b = r / h;
  float a = sqrt(1.0 - b * b);
  float k = dot(p, vec2(-b, a));
  if (k < 0.0) return length(p) - r;
  if (k > a * h) return length(p - vec2(0.0, h));
  return dot(p, vec2(a, b)) - r;
}
float burger(vec2 p) {
  float top = max(length((p - vec2(0.0, 0.08)) * vec2(1.0, 1.15)) - 0.74, -(p.y - 0.14));
  float patty = box(p - vec2(0.0, -0.09), vec2(0.7, 0.05)) - 0.05;
  float bun = box(p - vec2(0.0, -0.44), vec2(0.6, 0.07)) - 0.08;
  return min(min(top, patty), bun);
}
float star4(vec2 p) {
  p = abs(p);
  return (sqrt(p.x) + sqrt(p.y) - 0.95) * 0.55;
}
float chevron(vec2 p) {
  p.x = abs(p.x);
  float a = segment(p, vec2(0.0, 0.62), vec2(0.62, 0.05)) - 0.13;
  return min(a, segment(p, vec2(0.0, 0.05), vec2(0.62, -0.52)) - 0.13);
}
// Seven-segment characters. Bits: top, top right, bottom right, bottom, bottom left, top left, middle.
float segments(vec2 p, int bits) {
  p.x += 0.08 * -p.y;
  float d = 9.0;
  const float X = 0.42;
  const float Y = 0.8;
  if ((bits & 1) != 0) d = min(d, segment(p, vec2(-X, Y), vec2(X, Y)));
  if ((bits & 2) != 0) d = min(d, segment(p, vec2(X, Y), vec2(X, 0.0)));
  if ((bits & 4) != 0) d = min(d, segment(p, vec2(X, 0.0), vec2(X, -Y)));
  if ((bits & 8) != 0) d = min(d, segment(p, vec2(-X, -Y), vec2(X, -Y)));
  if ((bits & 16) != 0) d = min(d, segment(p, vec2(-X, 0.0), vec2(-X, -Y)));
  if ((bits & 32) != 0) d = min(d, segment(p, vec2(-X, Y), vec2(-X, 0.0)));
  if ((bits & 64) != 0) d = min(d, segment(p, vec2(-X, 0.0), vec2(X, 0.0)));
  if ((bits & 128) != 0) d = min(d, length(p - vec2(0.0, -Y)) - 0.03);
  return d - 0.1;
}

in vec3 vScreen;
uniform vec4 uClear; // a disc on the screen that is kept free: centre and radius in reference px, what is left

void draw() {
  vec2 p = vP;
  int id = int(vGlyph.x + 0.5);
  float k = vGlyph.y;
  float d = 9.0;
  float fill = 0.0; // extra soft light inside or around the shape
  if (id == 0) d = reticle(p, k);
  else if (id == 1) d = line(abs(p.x) + abs(p.y) - 0.7, 0.07);
  else if (id == 2) d = droplet(p);
  else if (id == 3) d = burger(p);
  else if (id == 4) d = min(box(p, vec2(0.72, 0.22)), box(p, vec2(0.22, 0.72)));
  else if (id == 5) d = chevron(p);
  else if (id == 6) d = max(hexagon(p, 0.72), 0.3 - length(p));
  else if (id == 7) d = star4(p);
  else if (id == 8) d = length(p) - 0.8;
  else if (id == 9) {
    vec2 q = vec2(abs(p.x), p.y + 0.12);
    float triangle = max(q.x * 0.866 + q.y * 0.5, -q.y) - 0.48;
    d = max(triangle, -min(box(p - vec2(0.0, 0.08), vec2(0.07, 0.24)), length(p + vec2(0.0, 0.34)) - 0.09));
  } else if (id == 10) d = min(segment(vec2(abs(p.x), p.y), vec2(0.0, 0.6), vec2(0.55, -0.1)), 9.0) - 0.12;
  else if (id == 11) d = segments(p, int(k + 0.5));
  else if (id == 12) {
    // Cooldown arc below the ship: k = readiness, fills from the middle outwards.
    float r = length(p);
    float a = abs(atan(p.x, -p.y));
    float track = max(line(r - 0.86, 0.035), a - 0.75);
    d = max(line(r - 0.86, 0.055), a - 0.75 * k);
    fill = 0.25 * (1.0 - smoothstep(0.0, 1.5 / vPx, track));
  } else if (id == 13) d = line(length(p) - 0.8, k > 0.0 ? 0.5 * k / vPx : 0.1); // k = its line, px
  else if (id == 14) {
    // Panel of the navigation inset. k = width / height.
    vec2 b = vec2(0.94 * k, 0.94) - 0.1;
    float edge = box(p, b) - 0.1;
    float stroke = 1.0 - smoothstep(0.4, 1.4, abs(edge) * vPx);
    float inside = 1.0 - smoothstep(-0.5, 0.5, edge * vPx);
    vec2 grid = abs(fract(vec2(p.x, p.y) * 2.5) - 0.5);
    float lines = inside * (1.0 - smoothstep(0.0, 1.2, (0.5 - max(grid.x, grid.y)) * vPx * 0.4));
    float a = max(inside * 0.55, stroke * 0.75);
    vec3 c = mix(vec3(0.003, 0.003, 0.012), vColor.rgb, max(stroke, 0.10 * lines));
    outColor = vec4(c, a * vColor.a);
    return;
  } else if (id == 15) {
    // Soft light, for pops and glows.
    float r = length(p);
    outColor = vec4(vColor.rgb, vColor.a * pow(max(1.0 - r, 0.0), 2.0));
    return;
  }
  if (id == 16) {
    // Soft dark plate behind text. k = width / height.
    float e = box(p, vec2(0.62 * k, 0.62) - 0.3) - 0.3;
    outColor = vec4(vec3(0.002, 0.004, 0.014), vColor.a * (1.0 - smoothstep(-0.15, 0.3, e)));
    return;
  }
  if (id == 17) {
    // A knot of gas: three arms that wind into a bright middle.
    float r = length(p);
    float arm = abs(fract(atan(p.y, p.x) * 0.4774648 + 0.9 * log(r + 0.05)) - 0.5);
    d = min(max((arm - 0.16) * r * 1.6, r - 0.94), r - 0.24);
  }
  if (id == 18) {
    // An arrow bent round the middle, from the side toward the foot: k = 1 on the right side, -1 on the left one.
    float r = length(p);
    float along = (atan(p.x * k, -p.y) - 0.9) * 0.86;
    float beside = abs(r - 0.86);
    float shaft = max(beside - 0.045, max(0.17 - along, along - 0.72));
    float head = max(beside - 0.72 * along, along - 0.2) * 0.8;
    d = min(shaft, head);
  }
  // A level stroke. k = its line, px.
  if (id == 19) d = box(p, vec2(0.9, 0.5 * k / vPx));
  float px = d * vPx;
  float a = max(1.0 - smoothstep(-0.6, 0.6, px), fill);
  // A thin dark edge keeps icons readable on bright clouds.
  float shade = 0.85 * (1.0 - smoothstep(1.0, 5.0, px));
  float alpha = max(a, shade * (1.0 - a));
  if (alpha < 0.004) discard;
  outColor = vec4(vColor.rgb * a / alpha, alpha * vColor.a);
}

void main() {
  draw();
  float away = distance(vScreen.xy / vScreen.z, uClear.xy);
  outColor.a *= mix(uClear.w, 1.0, smoothstep(0.8 * uClear.z, uClear.z + 0.001, away));
}
