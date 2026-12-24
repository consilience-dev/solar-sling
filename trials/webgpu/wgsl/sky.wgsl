// The sky behind everything: air, stars and the sun's disc.
fn skyLight(eye: vec3f, sun: vec3f, ray: vec3f, light: f32, pixel: f32) -> vec4f {
  let dir = normalize(ray);
  var way = airReach(eye, dir);
  let m = dot(eye, dir);
  let low = AIR_RADIUS - AIR_BASIN;
  let d = m * m - dot(eye, eye) + low * low;
  let down = -m - sqrt(max(d, 0.0));
  let hits = d > 0.0 && down > 0.0;
  if (hits) { way.y = min(way.y, down); }
  let air = airAlong(eye, sun, dir, way.x, way.y, 16);
  var color = air[0] * light;
  if (!hits) {
    let c = dot(dir, sun);
    let off = sqrt(max(0.0, 2.0 - 2.0 * c));
    let disc = smoothstep(0.0031 + pixel, 0.0031 - pixel, off);
    color += air[1] * light * (disc * 900.0 + 0.0008 / (off * off + 0.0002));
    // Stars, in cells on a box round the eye.
    let a = abs(dir);
    let big = max(a.x, max(a.y, a.z));
    let q = dir / big * 120.0;
    let cell = floor(q);
    var n = vec3u(vec3i(cell) + 1000) * vec3u(1597334673u, 3812015801u, 2798796415u);
    var h = (n.x ^ n.y ^ n.z) * 1597334673u;
    h = (h ^ (h >> 15u)) * 2246822519u;
    let r = vec4f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u), f32(h >> 24u)) / 255.0;
    let at = normalize(cell + 0.2 + 0.6 * r.xyz);
    let near = length(at - dir) / max(pixel * 0.8, 0.0003);
    let bright = pow(max(r.w - 0.9, 0.0) / 0.1, 7.0) * 1.8;
    color += air[1] * air[1] * smoothstep(0.03, 0.0, color.g) * bright * exp(-near * near) * mix(vec3f(1.0, 0.8, 0.6), vec3f(0.7, 0.85, 1.0), r.x);
  }
  return vec4f(color, 1e9);
}
