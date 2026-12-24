#include <common>
#include <noise>
#include <scars>
uniform float uTime;
uniform vec3 uShip;
uniform float uPress; // how far the ship's field is pressed in, 0 to 1
in vec3 vWorld;
in vec3 vNormal;
in vec2 vPlace;
flat in vec2 vHalf;
flat in float vFrame;
out vec4 outColor;

const vec3 CREAM = vec3(0.46, 0.41, 0.36);
const vec3 SLATE = vec3(0.13, 0.15, 0.24);
const vec3 FIELD = vec3(0.2, 0.85, 1.0);
const vec3 WARM = vec3(1.0, 0.55, 0.18);

/** 1 on a line at every whole number, `width` in the same units, never thinner than a pixel but fainter then. */
float lineAt(float x, float width) {
  float px = fwidth(x);
  float wide = max(width, px);
  return smoothstep(wide, wide - px, abs(fract(x + 0.5) - 0.5)) * min(1.0, width / wide);
}

void main() {
  vec3 toShip = uShip - vWorld;
  vec3 toEye = cameraPosition - vWorld;
  float away = length(toEye);

  // Never a wall between the camera and the ship: the plates there open in a fine pattern of dots.
  vec3 sight = uShip - cameraPosition;
  float share = dot(vWorld - cameraPosition, sight) / dot(sight, sight);
  if (share > 0.0 && share < 0.93) {
    float off = length(vWorld - cameraPosition - share * sight);
    float shut = smoothstep(WINDOW.x, WINDOW.y, off);
    float dots = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
    if (shut <= dots) discard;
  }

  vec3 n = normalize(vNormal);
  if (dot(n, toEye) < 0.0) n = -n;
  vec3 eye = toEye / away;

  vec3 c;
  vec3 glow = vec3(0.0);
  if (vFrame > 0.5) {
    bool ends = abs(vPlace.x) > vHalf.x - 0.01;
    float run = ends ? vPlace.y : vPlace.x;
    c = mix(SLATE, CREAM, step(0.5, fract(run / (2.0 * LAMP))));
    float lamp = lineAt(run / LAMP, 0.07);
    glow += WARM * lamp * 2.6;
  } else {
    // Plates in rows that are set off against each other, each with its own shade.
    vec2 p = vPlace / PANEL;
    p.x += 0.5 * mod(floor(p.y), 2.0);
    float shade = hash21(floor(p) + 3.7);
    float worn = fbm(vec3(vPlace * 0.03, 1.7), 3);
    c = mix(SLATE, CREAM, smoothstep(0.62, 0.7, shade));
    c *= 0.75 + 0.5 * fract(shade * 7.3) * 0.6 + 0.5 * (worn - 0.5);
    float near = 1.0 - smoothstep(150.0, 700.0, away);
    float seam = max(lineAt(p.x, 0.012), lineAt(p.y, 0.018));
    c *= 1.0 - 0.75 * seam;
    vec2 small = fract(p * vec2(4.0, 3.0)) - 0.5;
    c *= 1.0 - 0.3 * near * max(lineAt(p.x * 4.0, 0.02), lineAt(p.y * 3.0, 0.02));
    c *= 1.0 + 0.5 * near * smoothstep(0.05, 0.02, length(abs(small) - 0.42));
    // Bars of light across it give the speed, and a line along the middle the way.
    float inside = smoothstep(0.0, 6.0, vHalf.y - abs(vPlace.y));
    glow += FIELD * 0.55 * inside * lineAt(vPlace.x / BAR, 0.012);
    glow += FIELD * 0.4 * smoothstep(1.4, 0.8, abs(vPlace.y)) * step(0.5, fract(vPlace.x / 20.0));
    // A strip just inside the edge, so that the end of the hull is seen in time.
    float edge = min(vHalf.x - abs(vPlace.x), vHalf.y - abs(vPlace.y));
    glow += WARM * 0.7 * smoothstep(3.0, 4.0, edge) * smoothstep(6.0, 5.0, edge);

    // The spot straight below the ship: how high it is, and where it will touch.
    float height = abs(dot(toShip, n));
    float beside = length(toShip - dot(toShip, n) * n);
    float seen = smoothstep(SPOT.x, SPOT.y, height);
    float ring = 5.0 + 0.22 * height;
    float px = fwidth(beside);
    c *= 1.0 - 0.6 * seen * smoothstep(ring, 0.0, beside);
    glow += FIELD * seen * 1.1 * smoothstep(0.7 + px, 0.0, abs(beside - ring));
    // The field presses waves of light out of the plate.
    float wave = pow(0.5 + 0.5 * sin(beside * 0.55 - uTime * 14.0), 3.0);
    glow += FIELD * uPress * exp(-beside * beside / 260.0) * (0.25 + 0.9 * wave);
  }
  float rim = pow(1.0 - saturate1(dot(n, eye)), 3.0);
  scarAt(vWorld, normalize(vNormal), c, n, glow);
  float key = saturate1(dot(n, normalize(vec3(-0.45, 0.8, 0.4))));
  float fill = saturate1(dot(n, normalize(vec3(0.5, -0.7, 0.3))));
  vec3 light = vec3(0.13, 0.13, 0.2) + vec3(1.15, 1.0, 0.85) * key + vec3(0.32, 0.26, 0.55) * fill;
  c = c * light + vec3(0.16, 0.2, 0.36) * rim * 0.6;
  // Far plates sink a little into the dark, as rocks do.
  c *= mix(1.0, 0.45, smoothstep(600.0, 2400.0, away));
  outColor = vec4(c + glow, 1.0);
}
