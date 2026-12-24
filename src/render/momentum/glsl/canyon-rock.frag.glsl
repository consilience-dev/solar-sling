#include <common>
#include <noise>
uniform float uTime;
uniform vec3 uShip;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uHaze;
uniform vec3 uHeights; // rim, ledge, floor
// What is open: place and way on the plan, then half length, half width, bend, half angle.
uniform vec4 uLowAt[MOST];
uniform vec4 uLowSize[MOST];
uniform vec4 uHighAt[MOST];
uniform vec4 uHighSize[MOST];
// Both ends of the tunnel, and its radius.
uniform vec4 uMouths[2];
in vec3 vWorld;
in vec3 vNormal;
in vec2 vLight;
flat in float vKind;
out vec4 outColor;

/** How far inside an opening a place on the plan is, cu. Below 0 it is outside. */
float inside(vec4 at, vec4 size, vec2 p) {
  vec2 d = p - at.xy;
  float far = dot(d, at.zw);
  float beside = d.x * at.w - d.y * at.z;
  if (size.z <= 0.0) return min(size.y - abs(beside), size.x - abs(far));
  float away = length(d);
  return min(size.y - abs(away - size.z), (size.w - abs(atan(beside, far))) * max(away, 1.0));
}

float depthIn(bool isHigh, vec2 p) {
  float most = -1e5;
  for (int i = 0; i < MOST; i++) {
    vec4 size = isHigh ? uHighSize[i] : uLowSize[i];
    if (size.x < 0.0) break;
    most = max(most, inside(isHigh ? uHighAt[i] : uLowAt[i], size, p));
  }
  return most;
}

/** The normal, tilted by a height that is known only at each pixel. */
vec3 bump(vec3 n, float height, float strength) {
  vec3 px = dFdx(vWorld);
  vec3 py = dFdy(vWorld);
  vec3 r1 = cross(py, n);
  vec3 r2 = cross(n, px);
  float det = dot(px, r1);
  vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(abs(det) * n - strength * slope);
}

void main() {
  vec3 p = vec3(vWorld.x, vWorld.y, -vWorld.z);
  vec3 toEye = cameraPosition - vWorld;
  float away = length(toEye);
  float rim = uHeights.x;
  float ledge = uHeights.y;
  float floorY = uHeights.z;

  float edge = 1e4;
  if (vKind > 0.5 && vKind < 2.5) {
    bool isPlain = vKind > 1.5;
    if (isPlain || abs(p.y - ledge) < 1.0) {
      edge = -depthIn(isPlain, p.xz);
      if (edge < 0.0) discard;
    }
  }

  // Round holes in the faces where the tunnel begins and ends, with a collar of ice that shines through the fog.
  float collar = 0.0;
  if (vKind < 0.5) {
    for (int i = 0; i < 2; i++) {
      if (uMouths[i].w <= 0.0) continue;
      float past = distance(vWorld, uMouths[i].xyz) - uMouths[i].w;
      if (past < 0.0) discard;
      collar = max(collar, smoothstep(9.0, 5.0, past) + 0.35 * smoothstep(45.0, 0.0, past));
    }
  }

  // Never a wall between the camera and the ship: the rock there opens in a fine pattern of dots.
  vec3 sight = uShip - cameraPosition;
  float share = dot(vWorld - cameraPosition, sight) / dot(sight, sight);
  if (share > 0.0 && share < 0.93) {
    float off = length(vWorld - cameraPosition - share * sight);
    float shut = smoothstep(7.0, 16.0, off);
    float dots = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
    if (shut <= dots) discard;
  }

  vec3 n = normalize(vNormal);
  if (vKind < 2.5 && dot(n, toEye) < 0.0) n = -n;
  float mid = smoothstep(2600.0, 300.0, away);
  float level = smoothstep(0.55, 0.85, n.y);
  // A fold smaller than a few pixels only makes the picture crawl, so it goes as they grow.
  float px = max(length(dFdx(vWorld)), length(dFdy(vWorld)));
  float close = smoothstep(150.0, 25.0, away) * smoothstep(0.7, 0.15, px);

  // Layers of rock: thick beds of lava and dust, each with thin lines in it, not quite level.
  float dip = 0.02 * p.x - 0.013 * p.z + 13.0 * (valueNoise(p.xz * 0.004) - 0.5);
  float h = p.y + dip;
  float bed = valueNoise(vec2(h * 0.034, 1.5));
  float thin = valueNoise(vec2(h * 0.21, 7.5));
  float grain = fbm(p * vec3(0.045, 0.1, 0.045), 3);
  vec3 rust = vec3(0.36, 0.115, 0.05);
  vec3 cream = vec3(0.6, 0.33, 0.18);
  vec3 dark = vec3(0.115, 0.05, 0.045);
  vec3 c = mix(rust, cream, smoothstep(0.52, 0.78, bed + 0.25 * (thin - 0.5)));
  c = mix(c, dark, smoothstep(0.42, 0.2, bed + 0.2 * (thin - 0.5)));
  c *= 0.72 + 0.56 * grain;
  // Gullies run down the faces, with paler dust in them.
  float gully = valueNoise(vec3(p.x * 0.055, h * 0.006, p.z * 0.055));
  c = mix(c, vec3(0.5, 0.23, 0.12), (1.0 - level) * smoothstep(0.55, 0.85, gully) * 0.55);

  float height = 9.0 * bed * smoothstep(7.0, 2.0, px) + 2.4 * thin * smoothstep(0.9, 0.2, px) + 8.0 * gully * smoothstep(5.0, 1.5, px) + 3.0 * grain * smoothstep(0.8, 0.15, px);
  if (close > 0.0) {
    float fine = fbm(p * 0.33, 3);
    height += close * 0.8 * fine;
    c *= mix(1.0, 0.7 + 0.6 * fine, close);
  }

  float glow = 0.0;
  if (vKind > 0.5) {
    // Level ground: dust in ripples, with stones.
    vec2 q = p.xz;
    float dune = valueNoise(vec2(dot(q, vec2(0.075, 0.03)) + 2.5 * valueNoise(q * 0.012), dot(q, vec2(-0.008, 0.02))));
    float patches = fbm(q * 0.006, 3);
    vec3 dust = mix(vec3(0.45, 0.19, 0.095), vec3(0.26, 0.1, 0.06), smoothstep(0.35, 0.7, patches));
    vec3 stones = voronoi(q * 0.06);
    float stone = smoothstep(0.24, 0.12, stones.x) * step(0.72, stones.z) * mid;
    dust = mix(dust, vec3(0.17, 0.08, 0.06), stone);
    c = mix(dust * (0.85 + 0.3 * dune), c, vKind > 2.5 ? 1.0 : 0.0);
    height = vKind > 2.5 ? height : 4.0 * dune * smoothstep(3.0, 0.8, px) + 4.0 * stone * smoothstep(1.5, 0.4, px) + 14.0 * patches * smoothstep(12.0, 4.0, px);
  }

  float cracks = 0.0;
  if (vKind > 1.5 && vKind < 2.5) {
    // Farther off the plain is broken up by the other canyons of the labyrinth.
    vec2 q = p.xz * 0.00042 + 0.5 * (vec2(fbm(p.xz * 0.0005, 2), fbm(p.xz * 0.0005 + 9.0, 2)) - 0.5);
    vec3 v = voronoi(q);
    float gap = v.y - v.x;
    float isFar = smoothstep(420.0, 700.0, edge);
    cracks = smoothstep(0.1, 0.075, gap) * isFar;
    float lip = smoothstep(0.14, 0.1, gap) * isFar;
    c = mix(c, c * 0.75, lip);
    // The edge of the canyon is bare rock.
    c = mix(c, c * 0.55 + 0.05 * cream, smoothstep(26.0, 0.0, edge));
  }

  n = bump(n, height, vKind > 0.5 && vKind < 2.5 ? 0.7 : 1.0);
  vec3 sun = normalize(uSun);
  float sunSeen = vLight.x;
  if (vKind > 1.5 && vKind < 2.5) {
    sunSeen = 1.0 - cracks;
  }
  // Low light on a rough ground catches more than its angle says.
  float key = saturate1(dot(n, sun) * 0.88 + 0.12 * step(0.5, vKind) * step(vKind, 2.5));
  float skyward = 0.55 + 0.45 * n.y;
  float open = vLight.y;
  vec3 light = uSunColor * key * smoothstep(0.0, 1.0, sunSeen);
  light += uSkyColor * (0.12 + 1.05 * open) * skyward;
  // Light that the sunlit walls throw about.
  light += vec3(0.42, 0.17, 0.08) * (0.05 + open * (1.0 - open));

  if (vKind > 2.5) {
    // The tunnel is old lava. Daylight reaches in at its ends, and ribs of ice in it shine.
    float rib = abs(fract((dot(p.xz, vec2(0.5, 0.8660254))) / 70.0) - 0.5) * 70.0;
    float band = smoothstep(2.2, 0.6, rib) * (0.4 + 0.9 * grain);
    glow = band;
    c = mix(c * 0.7, vec3(0.3, 0.4, 0.5), 0.3 * band);
    light = vec3(0.1, 0.09, 0.13) + uSunColor * 0.2 * open * open + vec3(0.12, 0.42, 0.55) * smoothstep(30.0, 0.0, rib) * 0.7;
  }
  // The ship's own lamp and field light the rock beside it.
  float lamp = distance(vWorld, uShip);
  light += vec3(0.35, 0.65, 0.8) * 0.9 / (1.0 + lamp * lamp * 0.0035);

  c *= light;
  c += vec3(0.12, 0.6, 0.85) * glow * 0.8;

  // Fog on the floor: ever thinner higher up, worked out along the whole line of sight.
  float a = max(cameraPosition.y, floorY) - floorY;
  float b = max(p.y, floorY) - floorY;
  const float THIN = 40.0;
  float rise = b - a;
  float mean = abs(rise) < 0.5 ? exp(-a / THIN) : THIN * (exp(-a / THIN) - exp(-b / THIN)) / rise;
  float bank = 0.65 + 0.7 * valueNoise(vec3(p.xz * 0.011, uTime * 0.07));
  float fog = vKind > 2.5 ? 0.0 : 1.0 - exp(-mean * away * 0.0085 * bank);
  vec3 view = -toEye / away;
  float glare = pow(saturate1(dot(view, sun)), 5.0);
  vec3 fogColor = mix(vec3(0.34, 0.42, 0.66), vec3(1.25, 0.86, 0.62), 0.08 + 0.72 * sunSeen + 0.2 * glare);
  c = mix(c, fogColor * 0.72, fog * 0.94);

  // Dust in the air, blue toward the sun as the sky is there.
  float dusty = 1.0 - exp(-away / (vKind > 1.5 ? 6500.0 : 5200.0));
  vec3 hazeColor = uHaze * (0.42 + 0.4 * smoothstep(-0.6, 1.0, dot(view, sun))) + vec3(0.1, 0.17, 0.3) * glare;
  float deep = smoothstep(rim, floorY, 0.5 * (cameraPosition.y + p.y));
  hazeColor = mix(hazeColor, vec3(0.27, 0.24, 0.36) + 0.3 * hazeColor * glare, 0.85 * deep);
  if (vKind < 2.5) c = mix(c, hazeColor, dusty);
  c += vec3(0.12, 0.6, 0.85) * collar * 0.75 * exp(-away / 1500.0);
  outColor = vec4(c, 1.0);
}
