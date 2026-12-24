// A herd of long-legged animals. x east, y up, z south, m. The walk is worked out here, from the way an animal has gone.
fn patchAt(map: texture_2d<f32>, x: f32, z: f32, step: f32) -> f32 {
  let size = vec2f(textureDimensions(map));
  let at = clamp(vec2f(x, z) / step + size * 0.5, vec2f(0.0), size - 1.001);
  let i = vec2i(at);
  let f = at - vec2f(i);
  let a = textureLoad(map, i, 0).x;
  let b = textureLoad(map, i + vec2i(1, 0), 0).x;
  let c = textureLoad(map, i + vec2i(0, 1), 0).x;
  let d = textureLoad(map, i + vec2i(1, 1), 0).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Where the middle of a herd is: a slow loop round its own pasture.
fn herdMiddle(home: vec4f, t: f32) -> vec4f {
  let w = home.w;
  let a = w * t + home.z;
  let wide = 130.0;
  let at = home.xy + wide * vec2f(cos(a), 0.6 * sin(2.0 * a));
  let go = wide * w * vec2f(-sin(a), 1.2 * cos(2.0 * a));
  return vec4f(at, go);
}

// One animal, a step later. `a` is x, z, heading and speed, `b` the way gone, its size, its seed and its fear.
fn herdStep(a: vec4f, b: vec4f, slot: vec4f, home: vec4f, ship: vec4f, t: f32, dt: f32) -> mat4x4f {
  let middle = herdMiddle(home, t);
  let turn = atan2(middle.z, -middle.w);
  let c = cos(turn); let s = sin(turn);
  let wander = 3.0 * vec2f(sin(0.11 * t + 40.0 * b.z), cos(0.13 * t + 71.0 * b.z));
  let own = slot.xy + wander;
  let goal = middle.xy + vec2f(own.x * c - own.y * s, own.x * s + own.y * c);
  var fear = b.w * exp(-0.35 * dt);
  let off = a.xy - ship.xz;
  let away = max(length(off), 0.1);
  let near = smoothstep(75.0, 22.0, away) * smoothstep(70.0, 25.0, ship.w);
  fear = max(fear, near);
  let to = goal - a.xy;
  let far = length(to);
  var want = middle.zw + to / max(far, 0.01) * min(0.35 * far, 2.2 + 7.0 * fear);
  want += off / away * 15.0 * near;
  let most = 5.0 + 10.0 * fear;
  let fast = length(want);
  want *= min(1.0, most / max(fast, 0.01));
  var heading = a.z;
  if (fast > 0.3) {
    let goalTurn = atan2(want.x, -want.y);
    var d = goalTurn - heading;
    d -= 6.28318531 * round(d / 6.28318531);
    heading += clamp(d, -1.0, 1.0) * min(1.0, (1.6 + 3.0 * fear) * dt);
  }
  let speed = mix(a.w, max(length(want), 0.0), min(1.0, 2.2 * dt));
  let way = vec2f(sin(heading), -cos(heading));
  let at = a.xy + way * speed * dt;
  return mat4x4f(vec4f(at, heading, speed), vec4f(b.x + speed * dt, b.yz, fear), vec4f(0.0), vec4f(0.0));
}

// Which shapes an animal is drawn with, 0 the finest: one, or two where they give way to each other. 9 is none.
fn herdKind(a: vec4f, b: vec4f, map: texture_2d<f32>, step: f32, eye: vec3f, see: mat4x4f, reach: vec4f, fade: f32) -> vec2u {
  let here = vec3f(a.x, patchAt(map, a.x, a.y, step) + 2.5 * b.y, a.y) - eye;
  let far = length(here);
  let p = see * vec4f(here, 1.0);
  let room = 9.0;
  if (p.w < -room || abs(p.x) > p.w + room * see[0][0] + room || abs(p.y) > p.w + room * 2.0 + room) { return vec2u(9u); }
  // An animal is some m long, and its dots choose for themselves.
  let long = 7.0;
  var out = vec2u(9u);
  for (var k = 0u; k < 4u; k++) {
    if (far > reach[k] + long) { continue; }
    if (out.x == 9u) { out.x = k; }
    else if (far > reach[k - 1u] * (1.0 - fade) - long) { out.y = k; }
    if (out.x != k) { break; }
  }
  return out;
}

// Leaves out the dots that another shape draws.
fn herdGives(dot0: vec2f, far: f32, own: f32, before: f32, fade: f32) -> f32 {
  let lot = fract(52.9829189 * fract(dot(dot0, vec2f(0.06711056, 0.00583715))));
  if (lot < smoothstep(own * (1.0 - fade), own, far)) { discard; }
  if (before > 0.0 && lot >= smoothstep(before * (1.0 - fade), before, far)) { discard; }
  return 1.0;
}

struct HerdBody { at: vec3f, right: vec3f, up: vec3f, back: vec3f }

// A point of an animal: its place from the eye, its normal, and what its skin has to know.
fn herdPoint(
  a: vec4f, b: vec4f, map: texture_2d<f32>, step: f32, eye: vec3f, t: f32,
  rest: vec3f, normal: vec3f, part: vec4f
) -> mat3x3f {
  let size = b.y;
  let way = vec3f(sin(a.z), 0.0, -cos(a.z));
  let right0 = vec3f(cos(a.z), 0.0, sin(a.z));
  let fore = patchAt(map, a.x + way.x * 1.3 * size, a.y + way.z * 1.3 * size, step);
  let aft = patchAt(map, a.x - way.x * 1.3 * size, a.y - way.z * 1.3 * size, step);
  let ahead = normalize(vec3f(way.x, 0.7 * (fore - aft) / (2.6 * size), way.z));
  let run = clamp((a.w - 4.5) / 6.0, 0.0, 1.0);
  let stride = mix(3.0, 6.2, run) * size;
  let phase = b.x / stride + b.z * 17.0;
  let bob = 0.07 * sin(12.5663706 * phase) * clamp(a.w, 0.0, 1.5);
  let hip = 2.75 + bob - 0.12 * run;
  let up = normalize(cross(right0, ahead));
  let middle = vec3f(a.x, 0.5 * (fore + aft) + hip * size, a.y);

  var p = rest;
  var n = normal;
  let kind = i32(part.x + 0.5);
  if (kind == 1) {
    // A leg: the foot stands still on the ground while the body goes on, and swings forward in between.
    let leg = i32(part.y + 0.5);
    let side = select(-1.0, 1.0, (leg & 1) == 1);
    let front = select(1.0, -1.0, leg < 2);
    // Walking, one foot after the other. Running, in crossed pairs.
    let walk = fract(f32(leg) * 0.25 + select(0.0, 0.5, leg == 1 || leg == 2));
    let trot = select(0.0, 0.5, leg == 1 || leg == 2);
    let stands = mix(0.64, 0.42, run);
    let u = fract(phase + mix(walk, trot, step2(run)));
    var along = 0.0;
    var lift = 0.0;
    let half = 0.5 * stands * stride / size;
    if (u < stands) { along = mix(-half, half, u / stands); }
    else {
      let k = (u - stands) / (1.0 - stands);
      along = mix(half, -half, k * k * (3.0 - 2.0 * k));
      lift = sin(3.14159265 * k) * mix(0.55, 0.95, run);
    }
    let still = smoothstep(0.05, 0.6, a.w);
    along *= still; lift *= still;
    let root = vec3f(side * 0.36, -0.08, front * 0.82);
    let stand = vec3f(side * 0.52, 0.0, front * 0.95 + along);
    let under = middle + size * (right0 * stand.x - way * stand.z);
    let ground = patchAt(map, under.x, under.z, step);
    let foot = vec3f(stand.x, (ground - middle.y) / size + lift + 0.04, stand.z);
    // The knee: where two bones of one length meet.
    let bone = 1.62;
    let line = foot - root;
    let long = min(length(line), 2.0 * bone * 0.995);
    let dir = normalize(line);
    let bend = sqrt(bone * bone - 0.25 * long * long);
    let to = normalize(vec3f(side * 0.35, 0.0, select(0.8, -0.8, front > 0.0)));
    let out2 = normalize(to - dir * dot(to, dir));
    let knee = root + dir * long * 0.5 + out2 * bend;
    let end = root + dir * long;
    let v = part.z;
    var at = mix(root, knee, v * 2.0);
    var axis = normalize(knee - root);
    if (v > 0.5) { at = mix(knee, end, v * 2.0 - 1.0); axis = normalize(end - knee); }
    let sideways = normalize(cross(axis, vec3f(0.0, 0.0, 1.0)) + vec3f(1e-4, 0.0, 0.0));
    let across = cross(sideways, axis);
    p = at + sideways * rest.x + across * rest.z - axis * rest.y;
    n = sideways * normal.x + across * normal.z - axis * normal.y;
  } else if (kind == 2) {
    // The neck and head look about and reach forward in a run.
    let v = part.z;
    let look = 0.35 * sin(0.4 * t + 50.0 * b.z) * (1.0 - run);
    p.x += v * v * look;
    p.y -= v * v * (0.55 * run + 0.12 * sin(12.5663706 * phase + 0.6) * clamp(a.w * 0.3, 0.0, 1.0));
    p.z -= v * v * 0.35 * run;
  } else if (kind == 3) {
    let v = part.z;
    p.x += v * v * 0.5 * sin(1.7 * t + 31.0 * b.z);
    p.y += v * v * (0.12 * sin(2.3 * t + 9.0 * b.z) + 0.5 * run);
  }
  let place = middle + size * (right0 * p.x + up * p.y - ahead * p.z) - eye;
  let face = right0 * n.x + up * n.y - ahead * n.z;
  let ground = patchAt(map, place.x + eye.x, place.z + eye.z, step);
  return mat3x3f(place, face, vec3f((place.y + eye.y - ground) / size, b.z, part.w));
}
fn step2(x: f32) -> f32 { return smoothstep(0.3, 0.6, x); }

fn herdSkin(rest: vec3f, n0: vec3f, eye0: vec3f, sun: vec3f, sunLight: vec3f, skyLight: vec3f, shade: f32, more: vec3f, t: f32, far: f32) -> vec3f {
  let n = normalize(n0);
  let toEye = normalize(eye0);
  let seed = more.y;
  // Dusky violet on the back, pale below, with bands.
  let back = mix(vec3f(0.085, 0.05, 0.075), vec3f(0.16, 0.07, 0.05), seed);
  let belly = vec3f(0.42, 0.29, 0.2);
  let high = smoothstep(-0.25, 0.35, rest.y);
  let band = smoothstep(0.1, 0.35, sin(rest.z * 9.0 + 2.0 * sin(rest.x * 5.0 + seed * 20.0))) * smoothstep(200.0, 60.0, far);
  var tone = mix(belly, back, high);
  tone = mix(tone, tone * vec3f(2.3, 1.9, 1.6), 0.55 * band * high);
  let lit = max(dot(n, sun), 0.0);
  let open = 0.5 + 0.5 * n.y;
  let low = clamp(0.35 + 0.65 * smoothstep(0.0, 2.2, more.x), 0.0, 1.0);
  let bounce = vec3f(0.36, 0.2, 0.115) * sunLight * 0.32 * (1.0 - open);
  var c = tone * (sunLight * lit * shade + (skyLight * open + bounce) * low);
  // The sun shines through the edges, and the hide has a little gloss.
  let rim = pow(1.0 - max(dot(n, toEye), 0.0), 3.0);
  c += vec3f(0.5, 0.2, 0.09) * sunLight * rim * 0.22 * shade * max(dot(-toEye, sun) * 0.5 + 0.5, 0.0);
  let mid = normalize(toEye + sun);
  c += sunLight * shade * 0.06 * pow(max(dot(n, mid), 0.0), 24.0) * high;
  // Spots that glow, one after another.
  let pulse = 0.55 + 0.45 * sin(2.1 * t + rest.z * 3.0 + seed * 40.0);
  c += vec3f(0.12, 1.3, 1.05) * more.z * pulse * 1.3;
  return c;
}
