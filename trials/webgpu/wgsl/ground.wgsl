// The ground, from a picture of the whole ball to the grains beside the ship. Everything is in the frame of the place
// where the test starts: x east, y up, z south, m.
fn groundHash(p: vec2i) -> f32 {
  var n = (u32(p.x) * 1597334673u) ^ (u32(p.y) * 3812015801u);
  n = (n ^ (n >> 15u)) * 2246822519u;
  return f32((n ^ (n >> 13u)) & 0xffffffu) / 16777215.0;
}

struct GroundBit { slope: vec3f, high: f32, tone: f32 }

// One of the made materials, laid over the ground from its two main sides.
fn groundBit(map: texture_2d_array<f32>, grain: sampler, p: vec3f, dx: vec3f, dy: vec3f, n: vec3f, layer: i32) -> GroundBit {
  var out: GroundBit;
  var w = pow(abs(n), vec3f(5.0));
  w = max(w - 0.08 * max(w.x, max(w.y, w.z)), vec3f(0.0));
  w /= w.x + w.y + w.z;
  if (w.y > 0.0) {
    let t = textureSampleGrad(map, grain, p.xz, layer, dx.xz, dy.xz);
    let s = t.xy * 2.0 - 1.0;
    out.slope += w.y * vec3f(s.x, 0.0, s.y);
    out.high += w.y * t.z; out.tone += w.y * t.w;
  }
  if (w.x > 0.0) {
    let t = textureSampleGrad(map, grain, p.zy, layer, dx.zy, dy.zy);
    let s = t.xy * 2.0 - 1.0;
    out.slope += w.x * vec3f(0.0, s.y, s.x);
    out.high += w.x * t.z; out.tone += w.x * t.w;
  }
  if (w.z > 0.0) {
    let t = textureSampleGrad(map, grain, p.xy, layer, dx.xy, dy.xy);
    let s = t.xy * 2.0 - 1.0;
    out.slope += w.z * vec3f(s.x, s.y, 0.0);
    out.high += w.z * t.z; out.tone += w.z * t.w;
  }
  return out;
}

// The land from afar at one size, and how much of it there is to see.
fn groundLayer(map: texture_2d_array<f32>, grain: sampler, p: vec3f, dx: vec3f, dy: vec3f, n: vec3f, size: f32, off: f32, k: f32) -> GroundBit {
  if (k <= 0.0) { return GroundBit(vec3f(0.0), 0.5, 0.5); }
  let b = groundBit(map, grain, p / size + off, dx / size, dy / size, n, 3);
  return GroundBit(b.slope * k, mix(0.5, b.high, k), mix(0.5, b.tone, k));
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
  sunLight: vec3f, skyLight: vec3f, far: f32, pixel: f32, info: vec4f
) -> vec3f {
  let n = normalize(normal);
  let up = normalize(up0);
  let toEye = normalize(eye0);
  let dx = dpdx(p);
  let dy = dpdy(p);
  let foot = far * pixel / pow(max(dot(n, toEye), 0.05), 0.4);
  let cell = info.x;
  let rise0 = dot(n, up);
  let steep = sqrt(max(0.0, 1.0 - rise0 * rise0)) / max(rise0, 0.2);

  // Sizes of the same land, one inside the other: wide ones shape what narrow ones cover. A size whose squares would be
  // seen side by side gives way to the next.
  let vast = groundLayer(map, grain, p, dx, dy, n, 8192.0, 0.0, smoothstep(150.0, 45.0, foot));
  let broad = groundLayer(map, grain, p, dx, dy, n, 1365.33333, 0.31, smoothstep(80.0, 22.0, foot));
  let middle = groundLayer(map, grain, p, dx, dy, n, 178.086957, 0.17, smoothstep(13.0, 4.0, foot));
  let patches = 0.7 * (vast.high - 0.5) + (broad.high - 0.5) + 0.7 * (middle.high - 0.5);
  let rocky = smoothstep(0.28, 0.62, steep + 0.5 * patches);

  var slope = vec3f(0.0);
  // The piece itself holds what is wider than its steps.
  let coarse = smoothstep(2.0, 40.0, cell);
  slope += vast.slope * smoothstep(20.0, 300.0, cell) * 0.7;
  slope += broad.slope * coarse * 0.85;
  slope += middle.slope * mix(0.14, 0.75, smoothstep(0.7, 8.0, cell)) * mix(0.4, 1.0, rocky);
  var cavity = mix(1.0, 0.45 + 1.1 * middle.high, 0.5);
  var tint = 0.5 * (vast.tone - 0.5) + 0.7 * (broad.tone - 0.5) + 0.8 * (middle.tone - 0.5);

  // Rock comes through where it stands higher than the sand that fills its hollows.
  var bare = rocky;
  if (foot < 3.2) {
    let show = smoothstep(3.2, 1.2, foot);
    let q = p / 27.306667;
    let dq = dx / 27.306667;
    let eq = dy / 27.306667;
    let rock = groundBit(map, grain, q, dq, eq, n, 0);
    bare = mix(rocky, smoothstep(0.32, 0.68, rocky + 1.1 * (rock.high - 0.55) * (1.0 - abs(2.0 * rocky - 1.0)) + 0.12 * patches), show);
    let sand = groundBit(map, grain, q, dq, eq, n, 1);
    slope += mix(sand.slope * 0.42, rock.slope * 0.95, bare) * show;
    cavity *= mix(1.0, mix(0.86 + 0.28 * sand.high, 0.38 + 1.1 * rock.high, bare), show);
    tint += mix(0.3 * (sand.tone - 0.5), 0.8 * (rock.tone - 0.5), bare) * show;
  }
  if (foot < 0.22) {
    let show = smoothstep(0.22, 0.08, foot);
    let q = p / 4.0;
    let rock = groundBit(map, grain, q, dx / 4.0, dy / 4.0, n, 0);
    let grit = groundBit(map, grain, q, dx / 4.0, dy / 4.0, n, 2);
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
  let dark = smoothstep(0.0, 0.2, 0.8 * (vast.tone - 0.5) + (broad.tone - 0.5) + 0.6 * (middle.tone - 0.5)) * (1.0 - rocky) * smoothstep(0.34, 0.1, steep);
  tone = mix(tone, vec3f(0.1, 0.062, 0.045), 0.62 * dark);
  let stone = mix(vec3f(0.215, 0.105, 0.055), vec3f(0.38, 0.225, 0.13), clamp(0.5 + 1.5 * beds, 0.0, 1.0)) * exp(1.15 * beds);
  tone = mix(tone, stone, 0.85 * bare);
  // Dust lies on every ledge that faces the sky.
  let lies = smoothstep(0.62, 0.93, dot(bent, up)) * bare * 0.6;
  tone = mix(tone, base.rgb * 1.12, lies);
  tone *= clamp(1.0 + 1.05 * tint, 0.45, 1.7);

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
