precision highp float;
precision highp int;
#include <relativity>
#include <voyage-air>
#ifdef SHADE
#include <voyage-shade>
#endif
#include <tree-shade>
uniform vec3 uLeaf;       // light that a leaf gives back, that of the wood, and that of the whole roof from afar
uniform vec3 uRoof;
uniform vec3 uLie;        // straight out of the ground here
uniform vec2 uBlends;     // m from the eye: a tree begins to look like a part of the roof, and is one
uniform vec3 uBark;
uniform vec3 uUp;
uniform vec3 uTileAt;
uniform float uPixel;     // angle of a pixel
uniform float uStarK;
uniform float uCore;      // light left on the crown behind its sprays
// The roof's light for each part of its colour, as ground.frag.glsl has it for level ground, and what makes the crowns'
// own light and shade 1 in the middle.
#define ROOF_TONE (1.5 * vec3(1.12, 1.1, 1.06))
#define ROOF_EVEN 1.12
#define SPRAY 6.0         // leaves across half a spray
in vec3 vNormal;
in vec3 vOut;
in vec3 vPattern;
in vec3 vToEye;
in vec3 vSpray;
in vec4 vLook;
in vec2 vShow;
in vec3 vAirLight;
in vec3 vAirLeft;
in float vFar;
out vec4 outColor;

float dot3(ivec3 p) {
  uvec3 q = uvec3(p) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  n ^= n >> 15u;
  n *= 2246822519u;
  return float((n ^ (n >> 13u)) & 0xffffffu) * (1.0 / 16777215.0);
}
// Smooth noise about 0.5, and its slope.
vec4 soft(vec3 p) {
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i);
  vec3 u = f * f * (3.0 - 2.0 * f);
  vec3 du = 6.0 * f * (1.0 - f);
  vec4 sum = vec4(0.0);
  for (int c = 0; c < 8; c++) {
    vec3 at = vec3(c & 1, (c >> 1) & 1, c >> 2);
    float h = dot3(i + ivec3(at));
    vec3 w = mix(1.0 - u, u, at);
    vec3 s = mix(-du, du, at);
    sum += h * vec4(w.x * w.y * w.z, s.x * w.y * w.z, w.x * s.y * w.z, w.x * w.y * s.z);
  }
  return sum;
}

// A spray: leaves lying every way on a square, fewer to its edge. Less than 0 is between them, and more is across a leaf.
float spray(vec2 uv, int which) {
  vec2 p = uv * SPRAY;
  ivec2 i = ivec2(floor(p));
  float best = -1.0;
  for (int c = 0; c < 9; c++) {
    ivec2 o = i + ivec2(c % 3 - 1, c / 3 - 1);
    float a = dot3(ivec3(o, which));
    float b = dot3(ivec3(o, which + 977));
    vec2 at = vec2(o) + 0.2 + 0.6 * vec2(a, b);
    if (length(at / SPRAY) > 0.62 + 0.34 * fract(a * 13.0)) continue;
    float turn = 6.2831853 * fract(b * 17.0);
    vec2 d = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * (p - at);
    float inside = 1.0 - (d.x * d.x / 0.62 + d.y * d.y / 0.13);
    if (inside > 0.0) best = max(best, fract(a * 29.0));
  }
  return best;
}

void main() {
  // One shape gives way to the next pixel by pixel, each pixel to just one of the two.
  float mesh = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  if (vShow.x < 1.0 && (vShow.y > 0.0 ? mesh > vShow.x : 1.0 - mesh > vShow.x)) discard;
  float leaves = vLook.y;
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal);
  float foot = vFar * uPixel;
  float shade = 0.5;
  if (leaves > 1.5) {
    // Leaves too small for a pixel become one ragged patch as thick as they were.
    float fine = smoothstep(0.35, 1.1, 1.6 / (SPRAY * foot));
    float leaf = fine > 0.0 ? spray(vSpray.xy, int(vSpray.z)) : 0.4;
    float edge = 0.86 - length(vSpray.xy) + 0.5 * (soft(vPattern * 1.7).x - 0.5);
    if (fine > mesh ? leaf < 0.0 : edge < 0.0) discard;
    shade = clamp(mix(0.5, 0.2 + 0.75 * leaf, fine) + 0.7 * (soft(vPattern * 0.55).x - 0.5), 0.0, 1.0);
    n = normalize(normalize(vOut + uUp * 0.15) + 0.35 * n * (leaf - 0.4) * fine);
    leaves = 1.0;
  } else if (leaves > 0.5) {
    // Twigs and leaves in bunches, down to what a pixel can show.
    vec3 slope = vec3(0.0);
    float full = 0.0;
    float size = 1.9;
    float weight = 0.55;
    for (int i = 0; i < 4; i++) {
      float show = smoothstep(1.0, 3.0, size / foot);
      if (show <= 0.0) break;
      vec4 g = soft(vPattern / size);
      full += (g.x - 0.5) * weight * show;
      slope += g.yzw * weight * show;
      size *= 0.4;
      weight *= 0.8;
    }
    shade = clamp(0.5 + 1.5 * full, 0.0, 1.0);
    // Light goes round a crown as round one big soft ball, and round its bunches.
    n = normalize(n * 0.7 + normalize(vOut + uUp * 0.15) * 0.8 - slope * 0.55);
  }
  // Where sprays hide it, the inside of the crown is in their shadow.
  if (leaves > 0.5 && vLook.y < 1.5) shade *= uCore;
  float high = smoothstep(0.1, 0.95, vLook.x);
  // Inside a wood the sky is hidden below, and the sun gets to the tops.
  float open = mix(1.0, mix(0.18, 1.0, high), 0.35 + 0.65 * vLook.w);
  vec3 kind = mix(vec3(0.78, 0.94, 1.06), vec3(1.22, 1.06, 0.94), vLook.z);
  vec3 tone = mix(uBark, uLeaf * kind, leaves);
  tone *= mix(1.0, mix(0.35, 1.45, shade), leaves);

  float sunUp = dot(uUp, uAirSun);
  vec3 sun = uAirLight * airSun(uTileAt) * smoothstep(-0.006, 0.006, sunUp);
#ifdef SHADE
  sun *= cloudOpen(uUp, length(uTileAt) - uAirSize.x, vToEye, vFar, uPixel);
#endif
#ifdef CASTS
  // Trees stand in each other's shadow. Their own is in the light of their leaves already, so it is left out.
  sun *= treeOpen(-vToEye * vFar, 3.5);
#endif
  float lit = max(dot(n, uAirSun), 0.0);
  // Leaves let some of the light through.
  float back = leaves * 0.35 * pow(max(dot(-vToEye, uAirSun), 0.0), 3.0) + leaves * 0.12;
  vec3 color = tone * (sun * (lit + back) * open * mix(0.7, 1.0, shade) + airSky(sunUp) * open * (0.6 + 0.4 * dot(n, uUp)));
  // From afar the wood has to be as bright as the roof that the ground is painted with, whatever the sun and the slope.
  // So the light there is worked out as in ground.frag.glsl, and the tree only says where it is lighter and darker.
  float roof = smoothstep(uBlends.x, uBlends.y, vFar);
  if (roof > 0.0) {
    float eye = max(dot(uLie, vToEye), 0.0);
    float full = max(dot(uLie, uAirSun), 0.0) * smoothstep(-0.05, 0.06, dot(uLie, uAirSun));
    full *= mix(1.0, 1.55 / (0.55 + full + eye), 0.45) * (1.0 + 0.22 * pow(max(dot(vToEye, uAirSun), 0.0), 24.0));
    vec3 flat0 = ROOF_TONE * uRoof * (sun * full + airSky(sunUp) * (0.55 + 0.45 * dot(uLie, uUp)));
    float own = open * mix(0.35, 1.45, shade) * (0.35 + 0.65 * lit) / (0.35 + 0.65 * max(dot(uLie, uAirSun), 0.1));
    // Darker gaps, like those of the roof. With the sun behind the eye only lit sides are seen, which the roof has in it.
    own *= mix(0.6, 1.25, smoothstep(0.35, 1.0, own)) * (1.0 - 0.4 * (dot(vToEye, uAirSun) - sunUp * dot(vToEye, uUp)));
    color = mix(color, flat0 * mix(vec3(0.6), kind, leaves) * own * ROOF_EVEN, roof);
  }
  color = color * vAirLeft + vAirLight;
  if (uRelBeta > 0.0) color = relSurface(color, uStarK, relDoppler(-vToEye));
  outColor = vec4(color, 1.0);
}
