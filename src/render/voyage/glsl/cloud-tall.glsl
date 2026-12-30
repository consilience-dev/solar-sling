// Clouds with a landscape of their own: low decks, fields of cells with lanes between them, and a few towers far over
// them. What stands at a place is one rule for the eye, the sun and the ground below, so that shade and shadow belong to
// what is seen. Lengths in kilometres. It needs voyage-air, uWeatherBox, uCloudNoise and uTile.
const float TALL_BASE = 1.1;
const float TALL_TALL = 13.4;     // from there to the top of the highest towers
const float TALL_DECK = 0.11;     // the height of low decks as a share of that
const float TALL_CELLS = 0.62;    // how strongly fields of cells break a deck up
const float TALL_THICK = 14.0;    // light lost on each km
uniform mat3 uTallAxis;           // turns a direction so that the planet's axis points along y

// The noise, `wide` km from one repeat to the next, no finer than `foot` km.
vec4 puffs(vec3 at, float wide, float foot) {
  return textureLod(uCloudNoise, at / wide, log2(max(1.0, 0.45 * foot * NOISE / wide)));
}
// The points of the map are some km wide. The noise pulls its shapes apart, so that no square of it shows.
vec3 tallWarp(vec3 at, float foot) {
  float known = smoothstep(24.0, 6.0, foot);
  if (known <= 0.0) return vec3(0.0);
  return (puffs(at, uTile * 6.0, foot).xzw - vec3(0.5, 0.5, 0.4)) * known * ASTRAY / uAirSize.x;
}
// x cover, y how high the tops reach over the base, z the base, w what the noise begins with, 0 to 1.
vec4 tallPlace(vec3 up, vec3 at, float foot) {
  vec4 weather = textureLod(uWeatherBox, uTallAxis * up, log2(max(1.0, foot / MAP_KM)));
  float base = TALL_BASE + weather.z * LIFT;
  if (weather.x <= 0.01) return vec4(0.0, 0.5, base, 0.0);
  float melt = smoothstep(0.35, 1.7, foot);
  vec4 s = puffs(at * vec3(1.0, 1.35, 1.0) + (weather.y - 0.5) * vec3(24.0, 0.0, 17.0), uTile * 8.0, foot * (1.0 + 2.2 * melt));
  // Low decks are smooth sheets and high ones break up. From very far the single cells melt together.
  float n = 0.5 + 0.4 * (s.z - 0.5) + TALL_CELLS * (0.55 + 0.9 * weather.y) * (1.0 - 0.45 * melt) * (s.y - 0.46);
  // A few of the strongest cells grow into towers.
  float tower = smoothstep(0.38, 1.05, weather.y + 0.1 * melt + (s.y - 0.46) * mix(1.5, 0.7, melt) + (s.w - 0.4) * 0.12);
  float deck = TALL_DECK * (0.75 + 1.1 * weather.y);
  return vec4(weather.x, TALL_TALL * mix(deck, 1.0, tower), base, n);
}
// How thick the cloud is, 0 to 1, at `x` of the height of its tops.
float tallAt(vec3 at, float x, vec4 place, float known, float foot, bool isFine) {
  float n = place.w;
  if (known > 0.0) n += (puffs(at, uTile, foot).x - 0.5) * mix(0.45, 1.2, smoothstep(0.42, 0.62, place.w)) * known;
  // Where a cloud is thick it also stands high: heads and valleys, not a lid.
  x /= clamp(0.12 + 1.35 * (n - 0.14), 0.1, 1.0);
  if (x > 1.0) return 0.0;
  float shape = smoothstep(0.0, 0.1, x) * (1.0 - smoothstep(0.5, 1.0, x) * 0.55);
  float gate = mix(1.0, 0.27, place.x * shape);
  // From far away the heads cannot be seen one by one, and what is left is the mean of them.
  float d = mix(smoothstep(gate - 0.12, gate + 0.34, n), clamp((n - gate) / 0.3, 0.0, 1.0), known);
  if (d <= 0.0) return 0.0;
  float fine = 0.55;
  if (isFine && known > 0.0) {
    float more = smoothstep(0.5, 0.12, foot / (uTile * 0.125));
    if (more > 0.0) {
      float b = puffs(at, uTile * 0.125, foot).y;
      fine = mix(fine, b, more);
      float last = smoothstep(0.5, 0.12, foot / (uTile * 0.015625));
      if (last > 0.0) fine = mix(fine, 0.68 * b + 0.32 * puffs(at, uTile * 0.015625, foot).y, last);
    }
  }
  // Small heads stand on the large ones, and edges fray, more so on top.
  if (isFine && x * (1.0 + (1.0 - fine) * 0.8 * known) > 1.0) return 0.0;
  float fray = (1.0 - fine) * mix(0.45, 0.8, x);
  return clamp((d - fray * (1.0 - d * 0.55)) / max(0.05, 1.0 - fray), 0.0, 1.0);
}
