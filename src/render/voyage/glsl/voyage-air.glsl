// The air of one planet: light on its way through it. Lengths in kilometres from the planet's middle.
// Two things float in it. Gas scatters blue. Dust takes some of the blue away, and throws what it scatters forward, and
// the blue most of all, so that a low sun over a dusty planet stands in a blue glow.
uniform vec3 uAirEye;    // the eye
uniform vec3 uAirSun;    // unit direction to the star
uniform vec3 uAirLight;  // its light on white ground that faces it
uniform vec3 uAirSize;   // radius of the planet, height of the air, top
uniform vec3 uAirGas;    // scattered on each kilometre at the ground
uniform vec3 uAirDust;   // taken out by dust on each kilometre at the ground
uniform vec3 uAirKept;   // the share of it that is scattered and not swallowed
uniform vec3 uAirThrow;  // how much of that goes on forward

const float AIR_PI = 3.14159265;

// The air on the whole way out to the star, in kilometres of ground air. `c` is the cosine to straight up.
float airOut(float r, float c) {
  float h = uAirSize.y;
  float x = r / h;
  float thin = exp(min(60.0, (uAirSize.x - r) / h));
  float k = sqrt(x * 1.5708);
  if (c >= 0.0) return h * thin * k / (k * c + 1.0);
  // Below level: down to the lowest place of the way, and all the way from there.
  float low = r * sqrt(max(0.0, 1.0 - c * c));
  float most = exp(min(30.0, (uAirSize.x - low) / h));
  return h * (2.0 * most * sqrt(low / h * 1.5708) - thin * k / (1.0 - k * c));
}

vec3 airTake() { return uAirGas + uAirDust; }

// What is left of the star's light at a place.
vec3 airSun(vec3 p) {
  float r = max(length(p), uAirSize.x);
  return exp(-airTake() * airOut(r, dot(p, uAirSun) / r));
}

vec3 airForward(float c, vec3 g) {
  vec3 g2 = g * g;
  vec3 k = 1.0 + g2 - 2.0 * g * c;
  return (1.0 - g2) / (4.0 * AIR_PI * k * sqrt(k));
}

// Light that the air sends to the eye from `from` to `to` km along a unit direction, and what is left of the light behind it.
vec3 airAlong(vec3 dir, float from, float to, int steps, out vec3 left) {
  left = vec3(1.0);
  if (to <= from) return vec3(0.0);
  // The air is thickest at the lowest place of the way, so the steps are smallest there.
  float low = clamp(-dot(uAirEye, dir), from, to);
  float a = sqrt(low - from);
  float b = sqrt(to - low);
  float whole = a + b;
  float c = dot(dir, uAirSun);
  vec3 gas = uAirGas * (3.0 / (16.0 * AIR_PI)) * (1.0 + c * c);
  vec3 dust = uAirDust * uAirKept * airForward(c, uAirThrow);
  vec3 often = (uAirGas + uAirDust * uAirKept * uAirKept) / (4.0 * AIR_PI);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < steps; i++) {
    float x = (float(i) + 0.5) / float(steps) * whole - a;
    float t = low + x * abs(x);
    float wide = 2.0 * abs(x) * whole / float(steps);
    vec3 p = uAirEye + dir * t;
    float r = length(p);
    float thick = exp(min(1.0, (uAirSize.x - r) / uAirSize.y));
    float sunUp = dot(p, uAirSun) / r;
    float way = airOut(max(r, uAirSize.x), sunUp);
    vec3 lit = exp(-airTake() * way);
    // Light that was scattered before gets round more easily, and comes from everywhere.
    vec3 again = exp(-0.28 * airTake() * way) * smoothstep(-0.16, 0.2, sunUp);
    vec3 here = exp(-airTake() * thick * wide);
    sum += left * (1.0 - here) / max(airTake(), 1e-7) * ((gas + dust) * lit + often * again * 0.3);
    left *= here;
  }
  return sum * uAirLight * AIR_PI;
}

// Where a line from the eye goes into the air and out of it. x > y if it misses.
vec2 airReach(vec3 dir) {
  float m = dot(uAirEye, dir);
  float c = dot(uAirEye, uAirEye) - uAirSize.z * uAirSize.z;
  float d = m * m - c;
  if (d <= 0.0) return vec2(1.0, 0.0);
  float s = sqrt(d);
  return vec2(max(0.0, -m - s), -m + s);
}

// Light of the whole sky on level ground.
vec3 airSky(float sunUp) {
  float high = smoothstep(-0.14, 0.9, sunUp);
  vec3 depth = airTake() * uAirSize.y;
  vec3 kept = (uAirGas + uAirDust * uAirKept) / max(airTake(), 1e-7);
  return uAirLight * kept * (1.0 - exp(-depth * 1.3)) * high * 0.62;
}
