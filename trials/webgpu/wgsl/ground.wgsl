// The ground, from a picture of the whole ball to the grains beside the ship. Everything is in the frame of the place
// where the test starts: x east, y up, z south, m.
fn groundHash(p: vec2i) -> f32 {
  var n = (u32(p.x) * 1597334673u) ^ (u32(p.y) * 3812015801u);
  n = (n ^ (n >> 15u)) * 2246822519u;
  return f32((n ^ (n >> 13u)) & 0xffffffu) / 16777215.0;
}

struct GroundBit { slope: vec3f, high: f32, tone: f32 }

// A made material without its repeats. The plane is cut into triangles, and every corner shows another piece of the
// square, turned by quarters if the material has no direction. Between corners they fade into each other, the higher
// ground first. `count` squares go into the pattern's own length, so that it closes there. Mostly one or two lookups.
fn groundTile(map: texture_2d_array<f32>, grain: sampler, q: vec2f, dx: vec2f, dy: vec2f, layer: i32, count: i32, turns: bool) -> vec4f {
  let i = floor(q);
  let f = q - i;
  let isFar = f.x + f.y > 1.0;
  var w = vec3f(1.0 - f.x - f.y, f.x, f.y);
  if (isFar) { w = vec3f(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x); }
  w = max(w - 0.2, vec3f(0.0));
  w = w * w;
  var sum = vec4f(0.0);
  var all = 0.0;
  for (var k = 0; k < 3; k++) {
    if (w[k] <= 0.0) { continue; }
    var corner = vec2i(i);
    if (k == 0) { corner += select(vec2i(0), vec2i(1), isFar); }
    if (k == 1) { corner += vec2i(1, 0); }
    if (k == 2) { corner += vec2i(0, 1); }
    corner = ((corner % count) + count) % count;
    let lot = groundHash(corner + vec2i(131 * layer + 7, 57 * layer));
    let off = vec2f(lot, fract(lot * 631.7));
    var c = 1.0;
    var s = 0.0;
    if (turns) {
      let quarter = i32(fract(lot * 97.3) * 4.0);
      c = select(0.0, select(-1.0, 1.0, quarter == 0), (quarter & 1) == 0);
      s = select(0.0, select(-1.0, 1.0, quarter == 1), (quarter & 1) == 1);
    }
    let turn = mat2x2f(vec2f(c, s), vec2f(-s, c));
    var t = textureSampleGrad(map, grain, turn * q + off, layer, turn * dx, turn * dy);
    t = vec4f((t.xy * 2.0 - 1.0) * turn, t.zw);
    let k2 = w[k] * (0.08 + t.z * t.z);
    sum += k2 * t;
    all += k2;
  }
  return sum / all;
}

// One of the made materials, laid over the ground from its main sides. `size` is how wide its square is, m.
fn groundBit(map: texture_2d_array<f32>, grain: sampler, p0: vec3f, dx0: vec3f, dy0: vec3f, n: vec3f, layer: i32, size: f32) -> GroundBit {
  var out: GroundBit;
  let p = p0 / size;
  let dx = dx0 / size;
  let dy = dy0 / size;
  // What is wider than the pattern comes with places that never wrap round.
  let count = select(i32(round(16384.0 / size)), 1 << 20u, size > 16384.0);
  let turns = layer != 1;
  var w = pow(abs(n), vec3f(5.0));
  w = max(w - 0.08 * max(w.x, max(w.y, w.z)), vec3f(0.0));
  w /= w.x + w.y + w.z;
  if (w.y > 0.0) {
    let t = groundTile(map, grain, p.xz, dx.xz, dy.xz, layer, count, turns);
    out.slope += w.y * vec3f(t.x, 0.0, t.y);
    out.high += w.y * t.z; out.tone += w.y * t.w;
  }
  if (w.x > 0.0) {
    let t = groundTile(map, grain, p.zy, dx.zy, dy.zy, layer, count, turns);
    out.slope += w.x * vec3f(0.0, t.y, t.x);
    out.high += w.x * t.z; out.tone += w.x * t.w;
  }
  if (w.z > 0.0) {
    let t = groundTile(map, grain, p.xy, dx.xy, dy.xy, layer, count, turns);
    out.slope += w.z * vec3f(t.x, t.y, 0.0);
    out.high += w.z * t.z; out.tone += w.z * t.w;
  }
  return out;
}

// The land from afar at one size, and how much of it there is to see.
fn groundLayer(map: texture_2d_array<f32>, grain: sampler, p: vec3f, dx: vec3f, dy: vec3f, n: vec3f, size: f32, k: f32) -> GroundBit {
  if (k <= 0.0) { return GroundBit(vec3f(0.0), 0.5, 0.5); }
  let b = groundBit(map, grain, p, dx, dy, n, 3, size);
  return GroundBit(b.slope * k, mix(0.5, b.high, k), mix(0.5, b.tone, k));
}

// A slope out of its byte.
fn groundRise(t: vec2f) -> vec2f {
  let s = (t * 255.0 - 127.5) / 127.5;
  return s * abs(s);
}
// The normal of the measured heights, in the planet's axes, and in w how wide a dot of them is here, m.
fn groundRelief(whole: texture_2d<f32>, canyons: texture_2d<f32>, grain: sampler, up: vec3f, foot: f32) -> vec4f {
  let long = atan2(up.x, up.z) * 57.2957795;
  let lat = asin(clamp(up.y, -1.0, 1.0)) * 57.2957795;
  var s = groundRise(textureSampleLevel(whole, grain, vec2f(long / 360.0 + 0.5, 0.5 - lat / 180.0), log2(max(foot / 4622.0, 1.0))).xy);
  // The canyons, 463 m to the dot: from 105 to 55 degrees west and from 1 degree north to 15.5 south.
  let c = vec2f((long + 105.0) / 50.0, (1.0 - lat) / 16.5);
  let edge = min(min(c.x, 1.0 - c.x) * 50.0, min(c.y, 1.0 - c.y) * 16.5);
  let k = smoothstep(0.02, 0.6, edge);
  if (k > 0.0) { s = mix(s, groundRise(textureSampleLevel(canyons, grain, c, log2(max(foot / 463.0, 1.0))).xy), k); }
  // A wide dot is the mean of many slopes and lies flatter than each of them. That is given back.
  s *= 1.0 + 0.9 * smoothstep(60.0, 400.0, foot);
  let flat = max(length(up.xz), 0.001);
  let east = vec3f(up.z, 0.0, -up.x) / flat;
  return vec4f(normalize(up - east * s.x - cross(up, east) * s.y), exp2(mix(12.17, 8.85, k)));
}

// The beds of rock: a tone about 0 for a height, soft where they are thinner than a pixel.
fn groundBeds(high: f32, foot: f32) -> f32 {
  var sum = 0.0;
  var thick = 420.0;
  var weight = 0.5;
  for (var i = 0; i < 6; i++) {
    let show = smoothstep(1.0, 3.0, thick / foot);
    if (show <= 0.0) { break; }
    let at = high / thick + 7.3 * f32(i);
    let k = floor(at);
    let f = smoothstep(0.36, 0.64, at - k);
    sum += weight * show * (mix(groundHash(vec2i(i32(k), i)), groundHash(vec2i(i32(k) + 1, i)), f) - 0.5);
    thick *= 0.36;
    weight *= 0.86;
  }
  return sum;
}

// `tone` is the colour of the piece, `lights` holds what the sun and the sky send here, `far` the distance and `info`
// the width of the piece's steps, the height, the share of the sun past the mountains, and the shadow of near things.
fn groundLight(
  map: texture_2d_array<f32>, grain: sampler,
  normal: vec3f, up0: vec3f, eye0: vec3f, sun: vec3f, p: vec3f, base: vec4f,
  sunLight: vec3f, skyLight: vec3f, far: f32, pixel: f32, info: vec4f,
  whole: texture_2d<f32>, canyons: texture_2d<f32>, round0: sampler, turn: mat3x3f
) -> vec3f {
  let up = normalize(up0);
  var n = normalize(normal);
  // Where the steps of the piece are wider than the dots of the measured heights, the light goes by those.
  let relief = groundRelief(whole, canyons, round0, transpose(turn) * up, far * pixel);
  n = normalize(mix(n, turn * relief.xyz, smoothstep(0.45, 1.1, info.x / relief.w)));
  let toEye = normalize(eye0);
  let dx = dpdx(p);
  let dy = dpdy(p);
  let foot = far * pixel / pow(max(dot(n, toEye), 0.05), 0.4);
  let cell = info.x;
  let rise0 = dot(n, up);
  let steep = sqrt(max(0.0, 1.0 - rise0 * rise0)) / max(rise0, 0.2);

  // Sizes of the same land, one inside the other: wide ones shape what narrow ones cover. A size whose squares would be
  // seen side by side gives way to the next.
  let vast = groundLayer(map, grain, p, dx, dy, n, 8192.0, smoothstep(150.0, 45.0, foot));
  // From orbit: what lies between the measured dots, made up, and weak where the land is level.
  let wideAt = up * 3389520.0;
  let dw = dpdx(wideAt);
  let ew = dpdy(wideAt);
  let far1 = groundLayer(map, grain, wideAt, dw, ew, n, 32768.0, smoothstep(700.0, 180.0, foot) * smoothstep(25.0, 90.0, foot));
  let far2 = groundLayer(map, grain, wideAt, dw, ew, n, 131072.0, smoothstep(110.0, 350.0, foot));
  let broad = groundLayer(map, grain, p, dx, dy, n, 1365.33333, smoothstep(80.0, 22.0, foot));
  let middle = groundLayer(map, grain, p, dx, dy, n, 178.086957, smoothstep(13.0, 4.0, foot));
  let patches = 0.7 * (vast.high - 0.5) + (broad.high - 0.5) + 0.7 * (middle.high - 0.5);
  let rocky = smoothstep(0.28, 0.62, steep + 0.5 * patches);

  var slope = vec3f(0.0);
  // The piece itself holds what is wider than its steps.
  let coarse = smoothstep(2.0, 40.0, cell);
  slope += (far1.slope * 0.9 + far2.slope * 0.5) * (0.4 + 0.6 * smoothstep(0.01, 0.12, steep));
  slope += vast.slope * smoothstep(20.0, 300.0, cell) * 0.7;
  slope += broad.slope * coarse * 0.85;
  slope += middle.slope * mix(0.14, 0.75, smoothstep(0.7, 8.0, cell)) * mix(0.4, 1.0, rocky);
  var cavity = mix(1.0, 0.45 + 1.1 * middle.high, 0.5);
  var tint = 0.14 * (far1.tone - 0.5) + 0.14 * (far2.tone - 0.5) + 0.5 * (vast.tone - 0.5) + 0.7 * (broad.tone - 0.5) + 0.8 * (middle.tone - 0.5);

  // Rock comes through where it stands higher than the sand that fills its hollows.
  var bare = rocky;
  if (foot < 3.2) {
    let show = smoothstep(3.2, 1.2, foot);
    // Where only one of the two shows, the other is not looked up.
    var rock = GroundBit(vec3f(0.0), 0.5, 0.5);
    var sand = rock;
    if (rocky > 0.0) { rock = groundBit(map, grain, p, dx, dy, n, 0, 27.306667); }
    bare = mix(rocky, smoothstep(0.32, 0.68, rocky + 1.1 * (rock.high - 0.55) * (1.0 - abs(2.0 * rocky - 1.0)) + 0.12 * patches), show);
    if (bare < 1.0) { sand = groundBit(map, grain, p, dx, dy, n, 1, 27.306667); }
    // Ripples stand in fields. Between them the sand lies smooth.
    let ripples = mix(0.1, 0.5, smoothstep(-0.12, 0.14, (broad.tone - 0.5) + 0.6 * (middle.high - 0.5)));
    slope += mix(sand.slope * ripples, rock.slope * 0.95, bare) * show;
    cavity *= mix(1.0, mix(0.86 + 0.28 * sand.high, 0.38 + 1.1 * rock.high, bare), show);
    tint += mix(0.3 * (sand.tone - 0.5), 0.8 * (rock.tone - 0.5), bare) * show;
  }
  if (foot < 0.22) {
    let show = smoothstep(0.22, 0.08, foot);
    var rock = GroundBit(vec3f(0.0), 0.5, 0.5);
    var grit = rock;
    if (bare > 0.0) { rock = groundBit(map, grain, p, dx, dy, n, 0, 4.0); }
    if (bare < 1.0) { grit = groundBit(map, grain, p, dx, dy, n, 2, 4.0); }
    slope += mix(grit.slope * 0.7, rock.slope * 0.9, bare) * show;
    cavity *= mix(1.0, mix(0.6 + 0.6 * grit.high, 0.5 + 0.9 * rock.high, bare), show);
    tint += mix(0.9 * (grit.tone - 0.5), 0.6 * (rock.tone - 0.5), bare) * show;
  }

  // Beds lie level in the walls and stand out as ledges.
  let bent0 = info.y + 26.0 * (middle.high - 0.5) + 60.0 * (broad.high - 0.5);
  let thin = max(foot * max(steep, 0.25), 0.02);
  let beds = groundBeds(bent0, thin);
  let above = groundBeds(bent0 + max(1.6, thin * 2.0), thin);
  slope += up * clamp((above - beds) * 2.6, -0.9, 0.9) * bare;

  slope -= n * dot(slope, n);
  let bent = normalize(n - slope);

  // Dust is bright and ochre, sand blown together is dark and nearly grey, and rock lies between them.
  var tone = base.rgb * vec3f(1.12, 0.98, 0.8);
  let dark = smoothstep(0.0, 0.2, 0.8 * (vast.tone - 0.5) + (broad.tone - 0.5) + 0.6 * (middle.tone - 0.5)) * (1.0 - rocky) * smoothstep(0.34, 0.1, steep) * smoothstep(70.0, 20.0, foot);
  tone = mix(tone, vec3f(0.1, 0.062, 0.045), 0.62 * dark);
  let stone = mix(vec3f(0.215, 0.105, 0.055), vec3f(0.38, 0.225, 0.13), clamp(0.5 + 1.5 * beds, 0.0, 1.0)) * exp(1.15 * beds);
  tone = mix(tone, stone, 0.85 * bare);
  // Dust lies on every ledge that faces the sky.
  let lies = smoothstep(0.62, 0.93, dot(bent, up)) * bare * 0.6;
  tone = mix(tone, base.rgb * 1.12, lies);
  tone *= clamp(1.0 + 1.05 * tint, 0.45, 1.7);
  // From far off, bare slopes are darker than the dust on level land.
  let afar = smoothstep(40.0, 200.0, foot);
  tone = mix(tone, vec3f(0.15, 0.085, 0.055), 0.55 * afar * smoothstep(0.06, 0.4, steep));
  tone *= mix(1.0, 0.82 + 0.36 * far1.high, afar);

  let straight = dot(n, sun);
  var lit = max(dot(bent, sun), 0.0) * smoothstep(-0.05, 0.08, straight);
  // Loose ground is as bright at its edge as in its middle, and brightest with the sun behind the eye.
  let view = max(dot(bent, toEye), 0.0);
  lit *= mix(1.0, 1.55 / (0.55 + lit + view), 0.4);
  lit *= 1.0 + 0.22 * pow(max(dot(toEye, sun), 0.0), 24.0);
  cavity = clamp(cavity * base.a, 0.12, 1.25);
  let open = 0.5 + 0.5 * dot(bent, up);
  // Lit ground sends some of its light up the walls and into the shadows.
  let back = sunLight * vec3f(0.36, 0.2, 0.115) * max(dot(up, sun), 0.0) * (1.0 - open) * 0.7;
  return tone * (sunLight * lit * info.z * info.w * mix(1.0, cavity, 0.45) + (skyLight * open + back) * cavity);
}
