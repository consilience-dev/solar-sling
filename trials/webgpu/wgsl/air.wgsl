// The air of Mars: light on its way through it. A port of src/render/voyage/glsl/voyage-air.glsl. Lengths in km from
// the planet's middle. Gas scatters blue. Dust takes some of the blue away and throws the most blue forward.
const AIR_PI: f32 = 3.14159265;
const AIR_RADIUS: f32 = 3389.52;
const AIR_HIGH: f32 = 11.1;
const AIR_TOP: f32 = 3484.52;
const AIR_GAS: vec3f = vec3f(0.00006, 0.00014, 0.0003);
const AIR_DUST: vec3f = vec3f(0.0088, 0.009, 0.0092);
const AIR_KEPT: vec3f = vec3f(0.97, 0.74, 0.46);
const AIR_THROW: vec3f = vec3f(0.63, 0.66, 0.74);
const AIR_TAKE: vec3f = vec3f(0.00886, 0.00914, 0.0095);
// The deepest basins lie so far below the mean radius.
const AIR_BASIN: f32 = 9.0;

// The air on the whole way out to the sun, in kilometres of ground air. `c` is the cosine to straight up.
fn airOut(r: f32, c: f32) -> f32 {
  let x = r / AIR_HIGH;
  let thin = exp(min(60.0, (AIR_RADIUS - r) / AIR_HIGH));
  let k = sqrt(x * 1.5708);
  if (c >= 0.0) { return AIR_HIGH * thin * k / (k * c + 1.0); }
  let low = r * sqrt(max(0.0, 1.0 - c * c));
  let most = exp(min(30.0, (AIR_RADIUS - low) / AIR_HIGH));
  return AIR_HIGH * (2.0 * most * sqrt(low / AIR_HIGH * 1.5708) - thin * k / (1.0 - k * c));
}

fn airForward(c: f32) -> vec3f {
  let g2 = AIR_THROW * AIR_THROW;
  let k = 1.0 + g2 - 2.0 * AIR_THROW * c;
  return (1.0 - g2) / (4.0 * AIR_PI * k * sqrt(k));
}

// What the air sends to the eye from `a` to `b` km along a unit direction (first column), and what is left of the light
// behind it (second column).
fn airAlong(eye: vec3f, sun: vec3f, dir: vec3f, a: f32, b: f32, steps: i32) -> mat3x3f {
  var left = vec3f(1.0);
  var sum = vec3f(0.0);
  if (b > a) {
    // The air is thickest at the lowest place of the way, so the steps are smallest there.
    let low = clamp(-dot(eye, dir), a, b);
    let before = sqrt(low - a);
    let whole = before + sqrt(b - low);
    let c = dot(dir, sun);
    let gas = AIR_GAS * (3.0 / (16.0 * AIR_PI)) * (1.0 + c * c);
    let dust = AIR_DUST * AIR_KEPT * airForward(c);
    let often = (AIR_GAS + AIR_DUST * AIR_KEPT * AIR_KEPT) / (4.0 * AIR_PI);
    for (var i = 0; i < steps; i++) {
      let x = (f32(i) + 0.5) / f32(steps) * whole - before;
      let t = low + x * abs(x);
      let wide = 2.0 * abs(x) * whole / f32(steps);
      let p = eye + dir * t;
      let r = length(p);
      let thick = exp(min(1.0, (AIR_RADIUS - r) / AIR_HIGH));
      let rise = dot(p, sun) / r;
      let way = airOut(max(r, AIR_RADIUS), rise);
      let lit = exp(-AIR_TAKE * way);
      // Light that was scattered before gets round more easily, and comes from everywhere.
      let again = exp(-0.28 * AIR_TAKE * way) * smoothstep(-0.16, 0.2, rise);
      let here = exp(-AIR_TAKE * thick * wide);
      sum += left * (1.0 - here) / AIR_TAKE * ((gas + dust) * lit + often * again * 0.55);
      left *= here;
    }
  }
  return mat3x3f(sum * AIR_PI, left, vec3f(0.0));
}

fn airReach(eye: vec3f, dir: vec3f) -> vec2f {
  let m = dot(eye, dir);
  let d = m * m - dot(eye, eye) + AIR_TOP * AIR_TOP;
  if (d <= 0.0) { return vec2f(1.0, 0.0); }
  let s = sqrt(d);
  return vec2f(max(0.0, -m - s), -m + s);
}

fn airSunAt(p: vec3f, sun: vec3f) -> vec3f {
  let r = max(length(p), AIR_RADIUS);
  return exp(-AIR_TAKE * airOut(r, dot(p, sun) / r));
}

// Light of the whole sky on level ground.
fn airSky(rise: f32) -> vec3f {
  let kept = (AIR_GAS + AIR_DUST * AIR_KEPT) / AIR_TAKE;
  return kept * (1.0 - exp(-AIR_TAKE * AIR_HIGH * 1.3)) * smoothstep(-0.14, 0.9, rise) * 0.8;
}
