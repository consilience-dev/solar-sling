// Ground of a planet that a story goes down to. The same land and light as ground.frag.glsl, with more to see on it, and
// made to be quick: every size of roughness is one look into a block of noise that was drawn once. The blocks repeat, so
// each size has its own number of repeats, and those are primes: no two places of the ground look alike.
precision highp float;
precision highp int;
precision highp sampler3D;
#include <relativity>
#include <voyage-air>
uniform vec2 uGrain;      // how rough the finest ground is, and how much its colour differs
uniform float uPixel;     // angle of a pixel
uniform vec4 uShip;       // the ship over this ground: where, in the pattern's metres, and the size of its shadow
uniform vec3 uShipDown;   // straight up at the ship
uniform vec3 uShipNose;
uniform float uStarK;
uniform float uTime;
uniform sampler3D uSoft;     // rough ground of three sizes: slope and height
uniform sampler3D uCrags;    // the same, broken as rock is
uniform sampler3D uThings;   // stones: height and slope, 8 cells across
uniform sampler3D uCrowns;   // the same for crowns of trees
centroid in vec3 vNormal;
centroid in vec3 vTone;
centroid in vec3 vPattern;
centroid in vec3 vToEye;
centroid in vec3 vSun;
centroid in vec3 vSky;
centroid in vec3 vAirLight;
centroid in vec3 vAirLeft;
centroid in vec3 vUp;
centroid in float vFar;
centroid in float vCover;
uniform vec2 uTreesEnd;   // m from the eye: where the ground under single trees begins to be a roof of leaves, and is one
uniform vec3 uLitter;     // the floor of the woods
centroid in float vWater;
#include <voyage-shade>
#include <tree-shade>
centroid in float vCell;
centroid in float vHeight;
uniform vec3 uWall;       // slopes where bare rock begins and is all there is, and how clearly its beds stand out
out vec4 outColor;

// Repeats of a block over the pattern's period, widest first. A block holds three sizes, so five looks give fifteen.
const int LOOKS = 5;
// The copy that is read is a little sharper than the size of a pixel asks for.
const float CRISP = -0.8;
const float OFTEN[LOOKS] = float[5](1.0, 11.0, 113.0, 1201.0, 12007.0);

// Roughness of three sizes: its slope, and then its height. The axes change places from one look to the next, so that
// nothing lies over itself. What is smaller than a pixel is not in it, for the block has smaller copies of itself.
vec4 rough(sampler3D block, int i) {
  vec3 p = vPattern / PERIOD * OFTEN[i];
  int turn = i % 3;
  vec4 r = turn == 0 ? texture(block, p, CRISP)
    : turn == 1 ? texture(block, vec3(p.y, -p.x, p.z) + 0.29, CRISP).yxzw
    : texture(block, vec3(p.z, p.y, -p.x) + 0.41, CRISP).zyxw;
  r = vec4((r.xyz - 0.5) * 9.0, (r.w - 0.5) * 3.0);
  if (turn == 1) r.x = -r.x;
  if (turn == 2) r.x = -r.x;
  return r;
}

float cell(int a, int b) {
  uint n = (uint(a) * 1597334673u) ^ (uint(b) * 3812015801u);
  n = (n ^ (n >> 15u)) * 2246822519u;
  return float((n ^ (n >> 13u)) & 0xffffffu) * (1.0 / 16777215.0);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 up = normalize(vUp);
  // Ground seen at a flat angle is squeezed, and its finest sizes would only flicker.
  float foot = vFar * uPixel / pow(max(dot(n, vToEye), 0.05), 0.3);
  float wet = smoothstep(0.42, 0.58, vWater);
  vec3 sun = vSun * cloudOpen(up, vHeight * 0.001, vToEye, vFar, uPixel);

  vec3 off = vPattern - uShip.xyz;
  off -= PERIOD * round(off / PERIOD);
  float below = dot(off, uShipDown);
  // The ship's shadow falls along the light, and the sky's light is missing right below it.
  float along = -below / max(0.12, dot(uAirSun, uShipDown));
  // Its shape is the ship's from above: a short body between two wings that sweep back.
  vec3 spot = off + uAirSun * along;
  float hidden = 0.0;
  if (uShip.w > 0.0 && dot(spot, spot) < 400.0) {
    float ahead = dot(spot, uShipNose);
    float aside = abs(dot(spot, cross(uShipNose, uShipDown)));
    float wing = max(ahead + 0.95 * aside - 3.2, -ahead - 0.35 * aside - 1.4);
    float body = length(vec2(aside / 1.5, (ahead - 0.3) / 3.6)) * 1.5 - 1.5;
    float edge = min(max(wing, aside - 4.6), body);
    float soft = 0.12 + 0.006 * along;
    hidden = 1.0 - smoothstep(-soft, soft, edge);
  }
  hidden *= step(0.0, along) * smoothstep(-0.1, 0.05, dot(uAirSun, uShipDown));
  sun *= 1.0 - hidden;
#ifdef CASTS
  sun *= treeOpen(-vToEye * vFar, 0.3);
#endif

  vec3 color = vec3(0.0);
  float shade = 0.0;
  if (wet < 1.0) {
    float flatness = dot(n, up);
    float lean = sqrt(max(0.0, 1.0 - flatness * flatness)) / max(flatness, 0.2);
    // Bare rock is broken and grass is soft, so the same noise is folded where the ground is steep.
    float craggy = smoothstep(uWall.x * 0.7, uWall.y, lean) * (1.0 - vCover);
    vec3 slope = vec3(0.0);
    float cracks = 0.0;
    float tint = 0.0;
    for (int i = 0; i < LOOKS; i++) {
      // The middle one of its sizes.
      float size = PERIOD / 11.0 / OFTEN[i];
      if (size * 2.2 < foot * 1.5) break;
      // Wide ones are only for ground whose points are too far apart to have them.
      float weight = size > 60.0 ? 0.2 * smoothstep(1.0, 0.4, size / (vCell * 3.0)) : 0.5;
      if (weight <= 0.0) continue;
      vec4 r = vec4(0.0);
      if (craggy < 0.98) r = rough(uSoft, i) * (1.0 - craggy);
      if (craggy > 0.02) {
        vec4 rock = rough(uCrags, i);
        r += rock * craggy;
        cracks += smoothstep(0.35, 0.85, rock.w) * weight;
      }
      slope += r.xyz * weight;
      shade += r.w * weight;
      tint += r.w * (i == 1 || i == 2 ? 1.0 : 0.7);
    }
    slope *= uGrain.x * mix(0.62, 1.15, craggy);

    // Far away the wood is a roof of leaves. Near by it is trees, and this is the floor between them.
    float roof = vCover * smoothstep(uTreesEnd.x, uTreesEnd.y, vFar);
    float under = vCover - roof;
    float gap = 0.0;
    float shown = 0.0;
    if (roof > 0.0) {
      for (int k = 0; k < 2; k++) {
        float size = k == 0 ? 11.0 : 44.0;
        float show = roof * smoothstep(0.8, 3.0, size / foot) * (k == 0 ? 1.0 : 0.45);
        if (show <= 0.0) continue;
        vec3 p = vPattern / PERIOD;
        vec4 g = k == 0 ? texture(uCrowns, p * 251.0) : texture(uCrowns, p.zxy * 61.0).xzwy;
        g = vec4(g.x * 2.0 - 1.0, (g.yzw * 2.0 - 1.0) * 3.0);
        slope += g.yzw * show * 0.5 / max(uGrain.x, 0.1) * 0.5;
        // Seen from the side, one crown hides the gap behind it.
        if (k == 0) shown = show;
        float seen = 0.25 + 0.75 * smoothstep(0.1, 0.8, dot(n, vToEye));
        gap = max(gap, show * seen * (g.x < 0.0 ? 1.0 : 0.45 * (1.0 - g.x)));
      }
      shade *= 1.0 - 0.6 * roof;
    }

    // Below a few metres there are stones, more of them where rock is near.
    float dark = 1.0;
    float bare = 0.0;
    float often = clamp(1.4 * craggy + 0.9 * shade - 0.1, 0.0, 1.0) * (1.0 - under * 0.6);
    for (int i = 0; i < 4; i++) {
      float repeats = i == 0 ? 293.0 : i == 1 ? 659.0 : i == 2 ? 1429.0 : 3121.0;
      float show = often * smoothstep(1.0, 3.5, 614.0 / (repeats * foot));
      if (show <= 0.0) break;
      vec3 p = vPattern / PERIOD * repeats;
      vec4 g = i % 2 == 0 ? texture(uThings, p) : texture(uThings, p.yzx).xwyz;
      g = vec4(g.x * 2.0 - 1.0, (g.yzw * 2.0 - 1.0) * 3.0);
      float on = smoothstep(0.0, 0.3, g.x);
      slope = mix(slope, slope * 0.4 - g.yzw * 0.9, on * show);
      dark = min(dark, 1.0 + show * 0.6 * min(g.x, 0.0));
      bare = max(bare, on * show);
    }
    slope -= n * dot(slope, n);
    vec3 bent = normalize(n - slope);

    vec3 ground = mix(vTone, uLitter, under);
    // As much as the gaps take once they can be seen is given back to the crowns, so that the wood is as bright near as far.
    ground *= 1.0 + 0.5 * roof + 0.7 * shown - 1.25 * gap;
    dark *= 1.0 - 0.72 * under;
    vec3 tone = ground * clamp(1.0 + shade * uGrain.y, 0.35, 1.8);
    // Meadows are not one green: drier where they stand higher, fresher in the hollows.
    float grass = clamp((tone.g - tone.b) * 14.0, 0.0, 1.0) * (1.0 - craggy) * (1.0 - roof);
    tone *= mix(vec3(1.0), mix(vec3(0.74, 0.92, 0.7), vec3(1.34, 1.1, 1.12), smoothstep(-0.55, 0.55, tint)), grass);
    // Nor is a wood: old trees stand dark, and young ones are light.
    tone *= 1.0 + 0.55 * roof * clamp(tint, -0.6, 0.6);
    // Steep ground sheds its earth. The beds of rock in it lie level, and are one all along a valley.
    float rise = dot(normalize(n - slope * 0.35), up);
    float steep = sqrt(max(0.0, 1.0 - rise * rise)) / max(rise, 0.2);
    float white = smoothstep(0.42, 0.6, min(tone.r, tone.b));
    float wall = smoothstep(uWall.x, uWall.y, steep) * (1.0 - vCover);
    if (wall > 0.0) {
      float beds = 0.0;
      float thick = 640.0;
      float weight = 0.5;
      for (int i = 0; i < 5; i++) {
        float show = smoothstep(1.0, 3.0, thick / (foot * max(steep, 0.25)));
        if (show <= 0.0) break;
        float at = vHeight / thick + 0.09 * shade + 7.3 * float(i);
        float k = floor(at);
        beds += weight * show * (mix(cell(int(k), i), cell(int(k) + 1, i), smoothstep(0.32, 0.68, at - k)) - 0.5);
        thick *= 0.38;
        weight *= 0.85;
      }
      vec3 rock = mix(vec3(0.62, 0.64, 0.7) * exp(beds * uWall.z), vec3(0.8), white);
      tone *= mix(vec3(1.0), rock * (1.0 - 0.42 * min(cracks, 1.2)), wall);
    }
    tone = mix(tone, vec3(dot(tone, vec3(0.4))) * vec3(0.95, 0.88, 0.82), 0.6 * bare);

    float straight = dot(n, uAirSun);
    float lit = max(dot(bent, uAirSun), 0.0) * smoothstep(-0.05, 0.06, straight);
    // Loose ground is as bright at its edge as in its middle, and brightest with the sun behind the eye.
    float eye = max(dot(bent, vToEye), 0.0);
    lit *= mix(1.0, 1.55 / (0.55 + lit + eye), 0.45);
    lit *= 1.0 + 0.22 * pow(max(dot(vToEye, uAirSun), 0.0), 24.0);
    float near = uShip.w > 0.0 ? exp(-dot(off, off) / 24.0) : 0.0;
    color = tone * (sun * lit * dark + vSky * (0.55 + 0.45 * dot(bent, up)) * (1.0 - 0.7 * near));
  }
  if (wet > 0.0) {
    vec3 wave = vec3(0.0);
    float hides = 0.012;
    for (int i = 1; i < LOOKS; i++) {
      float size = PERIOD / 11.0 / OFTEN[i];
      float show = smoothstep(1.5, 5.0, size / foot);
      float steep = i < 2 ? 0.05 : 0.11;
      // Two trains of waves cross each other, and shorter ones run slower.
      if (show > 0.0) {
        float run = uTime * 0.9 / sqrt(size) / 8.0;
        vec3 p = vPattern / PERIOD * OFTEN[i];
        vec3 a = (texture(uSoft, p + vec3(run, 0.3 * run, -0.6 * run)).xyz - 0.5) * 9.0;
        vec3 b = (texture(uSoft, p.zxy + vec3(-0.4 * run, run, 0.5 * run) + 0.37).yzx - 0.5) * 9.0;
        wave += (a + b) * 0.6 * steep * show;
      }
      hides += steep * steep * (1.0 - show) * 0.35;
    }
    wave -= up * dot(wave, up);
    vec3 face = normalize(up - wave);
    float rise = max(dot(up, vToEye), 0.02);
    float flat0 = max(dot(face, vToEye), 0.02);
    // Waves too small to see lean toward the eye, so a far sea is never a perfect mirror.
    float back = 0.02 + 0.98 * pow(1.0 - clamp(flat0 + 0.9 * sqrt(hides) * (1.0 - rise), 0.0, 1.0), 5.0);
    vec3 mid = normalize(vToEye + uAirSun);
    float c = max(dot(mid, face), 0.001);
    float c2 = c * c;
    // Beckmann: how many of the little faces throw the star at the eye.
    float glint = exp((c2 - 1.0) / (c2 * 2.0 * hides)) / (2.0 * hides * c2 * c2) * 0.08;
    glint *= 0.02 + 0.98 * pow(1.0 - max(dot(mid, vToEye), 0.0), 5.0);
    vec3 mirror = vSky * mix(vec3(1.25, 1.12, 1.0), vec3(0.62, 0.74, 0.95), clamp(2.0 * rise, 0.0, 1.0)) * 0.95;
    vec3 body = vTone * (sun * max(dot(up, uAirSun), 0.0) + vSky);
    vec3 sea = body * (1.0 - back) + mirror * back + sun * min(glint, 40.0);
    // A line of foam where it meets the land, near enough to see one.
    float foam = smoothstep(0.62, 0.5, vWater) * smoothstep(-0.1, 0.35, rough(uSoft, 2).w) * smoothstep(3.0, 0.5, foot);
    sea = mix(sea, vec3(0.7) * (sun * 0.6 + vSky), 0.6 * foam);
    color = mix(color, sea, wet);
  }
  color = color * vAirLeft + vAirLight;
  if (uRelBeta > 0.0) color = relSurface(color, uStarK, relDoppler(-vToEye));
  outColor = vec4(color, 1.0);
}
