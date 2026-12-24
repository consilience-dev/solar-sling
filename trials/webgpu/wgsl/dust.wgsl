// Dust in the air, and the air that moves it. x east, y up, z south, m, in the frame of the place. A box of cells goes
// with the ship. In it the air is worked out: it has to flow round the hull, and it takes the dust along.
fn dustNoise(map: texture_3d<f32>, s: sampler, p: vec3f) -> f32 {
  return textureSampleLevel(map, s, p, 0.0).x;
}

// How much dust hangs in still air: banks over the floor of the canyon, 1/m.
fn dustStill(map: texture_3d<f32>, s: sampler, p: vec3f, ground: f32, t: f32) -> f32 {
  let high = p.y - ground;
  let away = length((p.xz - vec2f(640.0, -330.0)) / vec2f(420.0, 300.0));
  let place = smoothstep(1.25, 0.55, away);
  if (place <= 0.0 || high > 70.0) { return 0.0; }
  let q = p + vec3f(-1.6 * t, 0.0, 0.7 * t);
  let wide = dustNoise(map, s, vec3f(q.x, 0.25 * q.y, q.z) / 310.0);
  let small = dustNoise(map, s, vec3f(q.x, 0.8 * q.y, q.z) / 84.0 + 0.37);
  // A shallow sea of dust with a clear top, and here and there a tower that rises out of it.
  let top = place * (7.0 + 13.0 * wide + 11.0 * (small - 0.4)) + 34.0 * smoothstep(0.66, 0.86, wide);
  let body = smoothstep(1.0, 0.72, high / max(top, 0.5)) * smoothstep(-3.0, 1.0, high);
  return place * (0.085 * body + 0.0016 * exp(-max(high, 0.0) / 14.0));
}

// The box: its middle, and the level axes to the right and back. `size` is its width, height and length.
fn dustToBox(p: vec3f, middle: vec3f, right: vec3f, size: vec3f) -> vec3f {
  let d = p - middle;
  let back = vec3f(-right.z, 0.0, right.x);
  return vec3f(dot(d, right), d.y, dot(d, back)) / size + 0.5;
}
fn dustFromBox(c: vec3f, middle: vec3f, right: vec3f, size: vec3f) -> vec3f {
  let d = (c - 0.5) * size;
  let back = vec3f(-right.z, 0.0, right.x);
  return middle + right * d.x + vec3f(0.0, d.y, 0.0) + back * d.z;
}

// 0 in the middle of the hull and 1 on its skin.
fn dustHull(p: vec3f, ship: vec3f, right: vec3f, up: vec3f, back: vec3f) -> f32 {
  let d = p - ship;
  return length(vec3f(dot(d, right) / 5.6, dot(d, up) / 2.1, (dot(d, back) - 0.2) / 6.1));
}

// A step of the air: every cell looks back along its wind and takes over what was there. rgb is the wind, m/s, a the dust.
fn dustMove(
  field: texture_3d<f32>, s: sampler, noise: texture_3d<f32>, ns: sampler, cell: vec3f, size: vec3f,
  middle: vec3f, right: vec3f, middle0: vec3f, right0: vec3f,
  ship: vec3f, shipSpeed: vec3f, shipRight: vec3f, shipUp: vec3f, shipBack: vec3f,
  ground: vec4f, thrust: f32, t: f32, dt: f32
) -> vec4f {
  let p = dustFromBox(cell, middle, right, size);
  let floor0 = ground.x + dot(p.xz - ship.xz, ground.yz);
  let here = dustToBox(p, middle0, right0, size);
  let wind = textureSampleLevel(field, s, clamp(here, vec3f(0.002), vec3f(0.998)), 0.0).xyz;
  let gone = p - wind * dt;
  let old = dustToBox(gone, middle0, right0, size);
  let still = vec4f(0.0, 0.0, 0.0, dustStill(noise, ns, gone, floor0, t));
  let edge = min(old, 1.0 - old);
  let inside = smoothstep(0.0, 0.07, min(edge.x, min(edge.y, edge.z)));
  var now = mix(still, textureSampleLevel(field, s, old, 0.0), inside);
  // Without wind the banks slowly close again.
  now.a = mix(now.a, still.a, 1.0 - exp(-0.05 * dt));
  now = vec4f(now.xyz * exp(-0.35 * dt), now.a);

  let d = p - ship;
  let fast = length(shipSpeed);
  // The two engines blow a jet back.
  for (var i = 0; i < 2; i++) {
    let q = d - shipBack * 6.2 - shipRight * select(-1.65, 1.65, i == 1) - shipUp * 0.3;
    let along = dot(q, shipBack);
    let off = length(q - shipBack * along);
    let k = exp(-pow(off / (1.3 + 0.16 * max(along, 0.0)), 2.0)) * smoothstep(-1.0, 0.5, along) * smoothstep(26.0, 4.0, along);
    now = vec4f(mix(now.xyz, shipSpeed * 0.3 + shipBack * 46.0 * thrust, k * min(1.0, 9.0 * dt)), now.a * (1.0 - 0.8 * k * min(1.0, 8.0 * dt)));
  }
  // The wake rolls up on its way.
  let swirl = length(now.xyz);
  let q = p * 0.16 + vec3f(0.0, 0.9 * t, 0.0);
  let roll = vec3f(sin(q.y * 1.3 + 2.0 * sin(q.z)), sin(q.z * 1.1 + 2.0 * sin(q.x)), sin(q.x * 1.2 + 2.0 * sin(q.y)));
  now = vec4f(now.xyz + roll * min(swirl, 24.0) * 0.9 * dt, now.a);

  // Close over the ground the ship presses on the air, and the air runs out to the sides and lifts dust.
  let high = p.y - floor0;
  let over = ship.y - ground.x;
  let press = smoothstep(42.0, 16.0, over) * exp(-dot(d.xz, d.xz) / 110.0) * smoothstep(0.0, -2.0, d.y);
  let out2 = vec3f(d.x, 0.0, d.z) / max(length(d.xz), 0.5);
  now = vec4f(now.xyz + (out2 * 170.0 - vec3f(0.0, 30.0, 0.0)) * press * dt, now.a * (1.0 - min(1.0, 7.0 * press * dt)));
  let slide = length(now.xz);
  now.a += smoothstep(3.6, 0.0, high) * smoothstep(3.0, 14.0, slide) * 0.11 * dt * smoothstep(0.075, 0.0, now.a) * 2.0;
  if (high < 0.0) { now = vec4f(now.x * 0.4, max(now.y, 0.0), now.z * 0.4, now.a); }

  let hull = dustHull(p, ship, shipRight, shipUp, shipBack);
  now.a *= smoothstep(0.98, 1.18, hull);
  if (hull < 1.0) { now = vec4f(shipSpeed, 0.0); }
  return vec4f(clamp(now.xyz, vec3f(-120.0), vec3f(120.0)), clamp(now.a, 0.0, 0.16));
}

fn dustCell(field: texture_3d<f32>, at: vec3i, top: vec3i) -> vec4f {
  return textureLoad(field, clamp(at, vec3i(0), top), 0);
}

// y: how much more air leaves a cell than comes in. x: the pressure that will put it right.
fn dustPress(field: texture_3d<f32>, at: vec3i, top: vec3i, cell: vec3f) -> vec4f {
  let r = dustCell(field, at + vec3i(1, 0, 0), top).x - dustCell(field, at - vec3i(1, 0, 0), top).x;
  let u = dustCell(field, at + vec3i(0, 1, 0), top).y - dustCell(field, at - vec3i(0, 1, 0), top).y;
  let b = dustCell(field, at + vec3i(0, 0, 1), top).z - dustCell(field, at - vec3i(0, 0, 1), top).z;
  return vec4f(0.0, 0.5 * (r + u + b), 0.0, 0.0);
}
fn dustEven(press: texture_3d<f32>, at: vec3i, top: vec3i) -> vec4f {
  let own = dustCell(press, at, top);
  let sum = dustCell(press, at + vec3i(1, 0, 0), top).x + dustCell(press, at - vec3i(1, 0, 0), top).x
    + dustCell(press, at + vec3i(0, 1, 0), top).x + dustCell(press, at - vec3i(0, 1, 0), top).x
    + dustCell(press, at + vec3i(0, 0, 1), top).x + dustCell(press, at - vec3i(0, 0, 1), top).x;
  return vec4f((sum - own.y) / 6.0, own.y, 0.0, 0.0);
}
fn dustRight(field: texture_3d<f32>, press: texture_3d<f32>, at: vec3i, top: vec3i, hull: f32) -> vec4f {
  let own = dustCell(field, at, top);
  if (hull < 1.0) { return own; }
  let push = 0.5 * vec3f(
    dustCell(press, at + vec3i(1, 0, 0), top).x - dustCell(press, at - vec3i(1, 0, 0), top).x,
    dustCell(press, at + vec3i(0, 1, 0), top).x - dustCell(press, at - vec3i(0, 1, 0), top).x,
    dustCell(press, at + vec3i(0, 0, 1), top).x - dustCell(press, at - vec3i(0, 0, 1), top).x);
  return vec4f(own.xyz - push, own.a);
}

// The dust between the eye and what is behind it: its light, and in a how much of the light behind comes through.
fn dustSee(
  scene: texture_2d<f32>, field: texture_3d<f32>, s: sampler, noise: texture_3d<f32>, ns: sampler, land: texture_2d<f32>, landStep: f32,
  uv: vec2f, dot0: vec2f, ray: vec3f, eye: vec3f, sun: vec3f, sunLight: vec3f, skyLight: vec3f,
  middle: vec3f, right: vec3f, size: vec3f, ship: vec3f, shipRight: vec3f, shipUp: vec3f, shipBack: vec3f, t: f32
) -> vec4f {
  let full = vec2f(textureDimensions(scene));
  let far = min(textureLoad(scene, vec2i(uv * full), 0).a, 1100.0);
  let dir = normalize(ray);
  let c = dot(dir, sun);
  let g = 0.62;
  let phase = 0.75 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.25 + 0.14;
  var left = 1.0;
  var light = vec3f(0.0);
  let n = fract(52.9829189 * fract(dot(dot0, vec2f(0.06711056, 0.00583715))));
  var gone = 0.0;
  for (var i = 0; i < 60; i++) {
    let wide = 0.9 + 0.062 * gone;
    let at = gone + wide * (0.15 + 0.85 * n);
    if (at > far) { break; }
    let p = eye + dir * at;
    let d = dustAt(field, s, noise, ns, land, landStep, p, middle, right, size, t);
    if (d > 0.0002) {
      let near = dustAt(field, s, noise, ns, land, landStep, p + sun * 4.5, middle, right, size, t);
      let next = dustAt(field, s, noise, ns, land, landStep, p + sun * 17.0, middle, right, size, t);
      var lit = exp(-(d * 4.0 + near * 11.0 + next * 26.0));
      // The hull's own shadow in the dust.
      let q = p - ship;
      let a = vec3f(dot(q, shipRight) / 5.2, dot(q, shipUp) / 1.6, dot(q, shipBack) / 5.6);
      let b = vec3f(dot(sun, shipRight) / 5.2, dot(sun, shipUp) / 1.6, dot(sun, shipBack) / 5.6);
      let k = max(-dot(a, b) / dot(b, b), 0.0);
      lit *= smoothstep(0.75, 1.15, length(a + b * k));
      let stays = exp(-d * wide);
      let tone = vec3f(0.95, 0.57, 0.31);
      light += left * (1.0 - stays) * tone * (sunLight * lit * phase * 2.3 + skyLight * 0.75 + sunLight * 0.012 + sunLight * 0.05 * sqrt(lit));
      left *= stays;
      if (left < 0.02) { break; }
    }
    gone += wide;
  }
  return vec4f(light, left);
}
fn dustAt(field: texture_3d<f32>, s: sampler, noise: texture_3d<f32>, ns: sampler, land: texture_2d<f32>, landStep: f32, p: vec3f, middle: vec3f, right: vec3f, size: vec3f, t: f32) -> f32 {
  let c = dustToBox(p, middle, right, size);
  let edge = min(c, 1.0 - c);
  let inside = min(edge.x, min(edge.y, edge.z));
  let k = smoothstep(0.0, 0.05, inside);
  var d = 0.0;
  if (k < 1.0) {
    let ground = textureLoad(land, clamp(vec2i(p.xz / landStep) + vec2i(textureDimensions(land)) / 2, vec2i(0), vec2i(textureDimensions(land)) - 1), 0).x;
    d = dustStill(noise, ns, p, ground, t) * (1.0 - k);
  }
  if (k > 0.0) { d += k * textureSampleLevel(field, s, c, 0.0).a; }
  if (d <= 0.0) { return 0.0; }
  let fine = dustNoise(noise, ns, (p + vec3f(-1.6 * t, -0.3 * t, 0.7 * t)) / 31.0);
  return d * clamp(0.25 + 1.5 * fine, 0.0, 2.0);
}
