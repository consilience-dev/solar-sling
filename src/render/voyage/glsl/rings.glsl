// Rings of ice round a planet, a sheet far thinner than anything that is drawn. `uRings` holds, from the inner edge to
// the outer one, how thick they are (light lost straight through, as a share of 3) and how bright the ice is.
uniform sampler2D uRings;
uniform mat3 uToAxis;       // turns a direction so that the planet's axis points along y
uniform vec2 uRingsAt;      // the inner and the outer edge from the planet's middle, km

vec2 ringAt(float r, float wide) {
  float x = (r - uRingsAt.x) / (uRingsAt.y - uRingsAt.x);
  if (x <= 0.0 || x >= 1.0) return vec2(0.0);
  float px = wide / (uRingsAt.y - uRingsAt.x) * float(textureSize(uRings, 0).x);
  vec2 t = textureLod(uRings, vec2(x, 0.5), log2(max(1.0, px))).rg;
  return vec2(t.x * t.x * 3.0, t.y);
}
// The light of the star that is left behind the rings, at a place `at` from the planet's middle.
float ringShade(vec3 at) {
  vec3 sun = uToAxis * uAirSun;
  at = uToAxis * at;
  float t = -at.y / sun.y;
  if (t <= 0.0) return 1.0;
  float r = length(at.xz + sun.xz * t);
  // The disc of the star is wide, so the finest rings throw no shadow of their own.
  return exp(-ringAt(r, 60.0).x / abs(sun.y));
}
