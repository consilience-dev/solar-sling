import { TUNING as LOOK, look } from './look.js';
import { pieces } from './pieces.js';

/** The hallway, the sealed door and the room without air, at any second of the scene. Centimetres; he runs towards +z. */
export const TUNING = {
  /** The wall is torn open; both doors have slammed; the air is gone (s). */
  breach: 1.32,
  /** From when each door falls, and how long it takes (s). */
  his: [2.42, 0.4],
  hers: [2.2, 0.4],
  empty: 2.95,
  /** A pipe bursts in the hallway behind him (s), this far behind where he is then (cm). */
  blast: 44.4,
  behind: 420,
  raised: 236,
  alarm: { every: 1.85, dark: 0.3 },
  /** Ice on the glass: from, to (s). */
  ice: [3.6, 26],
  /** This many repeats of the hallway stand round the camera. */
  repeats: 7,
  /** The hole: its middle (cm) and how wide things spread in it. */
  hole: [-262, 145, 368],
  spread: [0, 62, 105],
  /** What flies is slow in the end (cm/s). */
  drift: 26,
  /** What floats comes no nearer to the camera than this, or it is not drawn (cm). */
  clear: 260,
};
const D = LOOK.door;
const SPAN = LOOK.bay * 3;
const FAR = 600;
const THICK = 34;
const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};
const clamp = (x) => Math.min(1, Math.max(0, x));
/** The same number for the same thing every time. */
const chance = (i, k) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A picture with letters. */
function drawn(THREE, w, h, draw) {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  const g = c.getContext('2d');
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  let last;
  const show = (key, ...rest) => {
    if (key === last) return;
    last = key;
    g.clearRect(0, 0, w, h);
    draw(g, ...rest);
    map.needsUpdate = true;
  };
  return { map, show };
}
const FACE = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

function noAir(g) {
  g.fillStyle = '#160202';
  g.fillRect(0, 0, 1040, 220);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 190px ${FACE}`;
  g.fillText('NO AIR', 520, 120);
  for (const x of [84, 956]) {
    g.lineWidth = 17;
    g.lineJoin = 'round';
    g.strokeStyle = '#fff';
    g.beginPath();
    g.moveTo(x, 36);
    g.lineTo(x + 66, 178);
    g.lineTo(x - 66, 178);
    g.closePath();
    g.stroke();
    g.font = `800 96px ${FACE}`;
    g.fillText('!', x, 132);
  }
}
/** The air in the room as a bar that runs empty. */
function gauge(g, share, on) {
  const ink = share > 0.6 ? '#bfe8ff' : '#ff3b24';
  g.fillStyle = '#060204';
  g.fillRect(0, 0, 240, 840);
  g.fillStyle = g.strokeStyle = ink;
  g.textAlign = 'center';
  g.font = `800 92px ${FACE}`;
  g.fillText('AIR', 120, 104);
  g.lineWidth = 9;
  g.strokeRect(48, 142, 144, 500);
  const n = 10;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = (i + 0.5) / n < share ? 1 : 0.1;
    g.fillRect(64, 626 - (i + 1) * 47, 112, 38);
  }
  g.globalAlpha = on ? 1 : 0.18;
  g.font = `800 104px ${FACE}`;
  g.fillText(`${Math.round(share * 100)}%`, 120, 770);
  g.globalAlpha = 1;
}
/** A lock, open or shut. */
function lock(g, shut, on) {
  const ink = shut ? '#ff3b24' : '#bfe8ff';
  g.fillStyle = '#060204';
  g.fillRect(0, 0, 240, 840);
  g.fillStyle = g.strokeStyle = ink;
  g.globalAlpha = on ? 1 : 0.45;
  g.lineWidth = 24;
  g.beginPath();
  const y = shut ? 0 : -46;
  g.moveTo(74, 372);
  g.lineTo(74, 290 + y);
  g.arc(120, 290 + y, 46, Math.PI, 0);
  g.lineTo(166, shut ? 372 : 290);
  g.stroke();
  g.fillRect(44, 362, 152, 128);
  g.globalAlpha = 1;
  g.textAlign = 'center';
  g.font = `800 58px ${FACE}`;
  g.fillText(shut ? 'SEALED' : 'OPEN', 120, 610);
}

export async function build(gfx, { base = './set/' } = {}) {
  const { THREE } = gfx;
  const k = look(gfx);
  const { u } = k;
  const files = await Promise.all(
    ['hall', 'end', 'room', 'hull', 'loose'].map((f) => pieces(`${base}${f}.bin`, THREE)),
  );
  const [hallway, end, room, hull, loose] = files;
  const group = new THREE.Group();
  const show = (g, m, into = group) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.matrixAutoUpdate = true;
    into.add(mesh);
    return mesh;
  };
  const of = (file, name) => file.geometries[name];
  const most = (file, name) => of(file, name).userData.most;
  const { T } = gfx;
  const bright = (c, times) => k.plain(c.mul(times), { side: THREE.DoubleSide });
  const white = T.uniform(new THREE.Color(1, 1, 1));

  // The hallway: the same three bays again and again.
  const paint = {
    hall: k.hall(most(hallway, 'hall')),
    deck: k.hall(most(hallway, 'deck'), { deck: true }),
    strip: bright(u.strip, 5),
    lamp: bright(u.lamp, 5),
    beacon: bright(u.beacon, 9),
    screen: k.readouts(u.strip),
  };
  const stretches = Array.from({ length: TUNING.repeats }, () => {
    const g = new THREE.Group();
    show(of(hallway, 'hall'), paint.hall, g);
    show(of(hallway, 'deck'), paint.deck, g);
    for (const n of ['strip', 'lamp', 'beacon', 'screen'])
      show(of(hallway, `hall_${n}`), paint[n], g);
    group.add(g);
    return g;
  });
  const last = new THREE.Group();
  show(of(end, 'end'), k.hall(most(end, 'end'), { end: true }), last);
  show(of(end, 'enddeck'), k.hall(most(end, 'enddeck'), { deck: true, end: true }), last);
  show(of(end, 'end_strip'), paint.strip, last);
  show(of(end, 'end_lamp'), paint.lamp, last);
  group.add(last);
  // The hallway goes on into its own haze.
  const cap = show(
    new THREE.PlaneGeometry(360, 300).translate(0, 128, 0),
    k.plain(u.haze, { side: THREE.DoubleSide }),
  );

  // The displays beside the door, and the signs over the windows.
  const air = drawn(THREE, 240, 840, gauge);
  const key = drawn(THREE, 240, 840, lock);
  const sign = drawn(THREE, 1040, 220, noAir);
  sign.show('once');
  const quad = (pts) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  };
  const both = { side: THREE.DoubleSide };
  // Seen from the hallway, +x is on the left.
  for (const [map, s] of [
    [key.map, 1],
    [air.map, -1],
  ]) {
    const m = 139.5 * s;
    const z = D - 4.6;
    const pts = [
      [m + 11.5, 90, z],
      [m - 11.5, 90, z],
      [m - 11.5, 178, z],
      [m + 11.5, 178, z],
    ];
    show(quad(pts), k.screen(map, white.mul(1.7), both), last);
  }
  const signOn = T.uniform(new THREE.Color(1, 0, 0));
  const signs = k.screen(sign.map, signOn, both);
  const plates = (z0, z1) => {
    // `z0` looks down the hallway, `z1` the other way.
    const g = new THREE.Group();
    for (const [z, s] of [
      [z0, 1],
      [z1, -1],
    ])
      show(
        quad([
          [52 * s, 199, z],
          [-52 * s, 199, z],
          [-52 * s, 221, z],
          [52 * s, 221, z],
        ]),
        signs,
        g,
      );
    return g;
  };

  // His door and hers, each with its glass.
  const his = new THREE.Group();
  const doorSkin = k.hall(most(end, 'door'), { end: true });
  show(of(end, 'door'), doorSkin, his);
  show(of(room, 'hisback'), k.room(most(room, 'hisback')), his);
  his.add(plates(D + 1.2, D + 16.9));
  const pane = (z, breathes) => {
    const g = new THREE.PlaneGeometry(112, 88);
    g.translate(0, 150, 0);
    const m = new THREE.Mesh(g, k.glass(56, 106, 194, breathes));
    m.position.z = z;
    m.renderOrder = 6;
    return m;
  };
  his.add(pane(D + 9, true));
  const hers = new THREE.Group();
  show(of(room, 'herdoor'), k.room(most(room, 'herdoor')), hers);
  hers.add(plates(FAR + THICK - 16.9, FAR + THICK - 1.2), pane(FAR + THICK - 9, false));
  const roomSkin = k.room(most(room, 'room'));
  // The door's face to the room takes the room's light.
  const chamber = new THREE.Group();
  show(of(room, 'room'), roomSkin, chamber);
  show(of(room, 'hers'), k.room(most(room, 'hers')), chamber);
  show(of(room, 'room_lamp'), bright(u.roomLamp, 6), chamber);
  show(of(room, 'room_red'), bright(u.red, 30), chamber);
  show(of(room, 'room_her'), bright(u.her, 5), chamber);
  chamber.add(hers);
  group.add(chamber, his);
  const side = new THREE.Group();
  show(of(hull, 'hull'), k.hull(most(hull, 'hull')), side);
  show(of(hull, 'hull_ports'), k.plain(T.vec3(1.6, 2.2, 3)), side);
  group.add(side);
  // Over the empty lockers.
  const suits = drawn(THREE, 640, 110, (g) => {
    g.fillStyle = '#0a0d12';
    g.fillRect(0, 0, 640, 110);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 84px ${FACE}`;
    g.fillText('SPACE SUITS', 320, 60);
  });
  suits.show('once');
  const board = [
    [211, 244, 190],
    [211, 244, 330],
    [211, 268, 330],
    [211, 268, 190],
  ];
  show(quad(board), k.screen(suits.map, T.vec3(0.9, 0.97, 1.1), both), chamber);
  const sky = k.heavens();
  group.add(sky);

  // Everything that is not bolted down.
  const skins = new Map();
  const [hx, hy, hz] = TUNING.hole;
  const flying = loose.head.things.map((d, i) => {
    if (!skins.has(d.mesh)) skins.set(d.mesh, k.loose(most(loose, d.mesh)));
    const mesh = show(of(loose, d.mesh), skins.get(d.mesh));
    const at = new THREE.Vector3(...d.at);
    const c = (n) => chance(i + 1, n) * 2 - 1;
    const shard = d.kind === 'shard';
    const aim = new THREE.Vector3(hx, hy + c(1) * TUNING.spread[1], hz + c(2) * TUNING.spread[2]);
    if (shard) aim.copy(at);
    const far = at.distanceTo(aim);
    const out = new THREE.Vector3(
      -1,
      c(3) * 0.35 + (shard ? (at.y - hy) / 260 : 0.05),
      c(4) * 0.4 + (shard ? (at.z - hz) / 320 : 0),
    ).normalize();
    const spin = new THREE.Vector3(c(5), c(6), c(7)).normalize();
    const starts = shard ? 0 : 0.03 + far * 0.0007 + chance(i, 8) * 0.16;
    const takes = shard ? 0 : (0.3 + far * 0.0009) / Math.sqrt(d.light);
    const fast = shard ? 900 + 900 * chance(i, 9) : (2.1 * far) / Math.max(takes, 0.2);
    return {
      ...{ mesh, at, aim, out, spin, starts, takes, shard, kind: d.kind },
      fast: Math.min(1500, fast),
      turns: (1.2 + 3 * chance(i, 10)) * (shard ? 1.6 : 1),
      slow: TUNING.drift * (0.5 + chance(i, 11)),
    };
  });
  // One suit does not get far: it hangs outside the hole, turning, for the whole scene.
  const hangs = flying.find((f) => f.kind === 'suit');
  Object.assign(hangs, {
    slow: 1.2,
    stops: 440,
    out: new THREE.Vector3(-258, 91, 352).normalize(),
    turns: 1.1,
  });
  hangs.aim.set(hx, hy + 14, hz + 20);

  const mist = k.puffs(150, false);
  const dust = k.puffs(260, true);
  group.add(mist.mesh, dust.mesh);
  const cable = strap(THREE, k, group);

  const o = new THREE.Object3D();
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const none = new THREE.Matrix4().makeScale(0, 0, 0);

  function throwAll(t, eye) {
    const since = t - TUNING.breach;
    for (const f of flying) {
      const s = since - f.starts;
      const { mesh } = f;
      mesh.position.copy(f.at);
      let turned = 0;
      if (s > 0) {
        const share = f.takes ? clamp(s / f.takes) : 1;
        mesh.position.lerp(f.aim, share ** 2.1);
        // It lifts off the floor first.
        mesh.position.y += Math.sin(Math.PI * share) * 26 * (f.shard ? 0 : 1);
        const free = Math.max(0, s - f.takes);
        const stops = f.stops ?? f.fast * 1.7;
        const flown = stops * (1 - Math.exp((-free * f.fast) / stops)) + f.slow * free;
        mesh.position.addScaledVector(f.out, flown);
        turned = f.turns * (0.35 * share ** 2 + 1.6 * (1 - Math.exp(-free / 1.6)) + 0.1 * free);
      }
      // Nothing drifts through the camera.
      mesh.visible = since < 6 || mesh.position.distanceTo(eye) > TUNING.clear;
      mesh.quaternion.setFromAxisAngle(f.spin, turned);
    }
  }

  /** The air itself: white where it thins, rushing to the hole. */
  function blow(t, eye) {
    const since = t - TUNING.breach;
    const windy = since > 0 && since < 2.6;
    mist.mesh.visible = dust.mesh.visible = windy;
    if (windy) {
      for (let i = 0; i < 150; i++) {
        const c = (n) => chance(i + 31, n);
        const s = since - c(1) * (i < 26 ? 0.14 : 1.25);
        const life = i < 26 ? 0.3 + 0.35 * c(2) : 0.55 + 0.45 * c(2);
        const share = s / life;
        if (share < 0 || share > 1) {
          mist.mesh.setMatrixAt(i, none);
          continue;
        }
        // The first ones are the fire of the blast, which has nothing to burn a moment later.
        const fire = i < 26;
        p.set(-240 + 480 * c(3), 20 + 250 * c(4), i % 3 ? 90 + 480 * c(5) : -500 * c(5));
        if (fire) p.set(hx + 30, hy + 160 * (c(4) - 0.5), hz + 220 * (c(5) - 0.5));
        q.set(hx - 60, hy + 130 * (c(6) - 0.5), hz + 220 * (c(7) - 0.5));
        const way = share ** 1.8;
        p.lerp(q, fire ? way * 0.4 : way);
        if (fire) p.x += 190 * Math.sin(Math.PI * Math.min(1, share * 1.4)) * c(8) - 420 * way;
        else p.x -= Math.max(0, share - 0.75) * 1500;
        o.position.copy(p);
        o.lookAt(eye);
        o.rotateZ(c(9) * 6 + share * 1.5);
        o.scale.setScalar((fire ? 90 : 120) * (0.5 + c(10)) * (0.5 + share));
        o.updateMatrix();
        mist.mesh.setMatrixAt(i, o.matrix);
        const a = Math.sin(Math.PI * share) ** 0.8;
        const heat = fire ? Math.max(0, 1 - share * 1.7) : 0;
        mist.tint.setXYZW(
          i,
          0.4 + 6 * heat,
          0.46 + 2.1 * heat,
          0.54 + 0.35 * heat,
          a * (fire ? 0.6 : 0.2),
        );
      }
      mist.mesh.instanceMatrix.needsUpdate = mist.tint.needsUpdate = true;
    }
    streaks(t, eye);
  }
  /** Thin lines: dust in the wind down the hallway, then the sparks of the blast behind him. */
  function streaks(t, eye) {
    const wind = t - TUNING.breach;
    const spark = t - TUNING.blast;
    const now = wind > 0 && wind < 1.6 ? 'wind' : spark > 0 && spark < 2.2 ? 'spark' : '';
    dust.mesh.visible = now !== '';
    if (!now) return;
    for (let i = 0; i < 260; i++) {
      const c = (n) => chance(i + 501, n);
      let a = 0;
      if (now === 'wind') {
        const share = ((wind * 1.5 + c(1)) % 1) + 0;
        // The doors cut it off.
        const shut = smooth((TUNING.his[0] + TUNING.his[1] - t) / 0.12);
        const z = -1500 + 1500 * c(2) + 900 * share;
        p.set(-110 + 220 * c(3), 12 + 225 * c(4), Math.min(z, 60));
        q.copy(p).add({ x: 0, y: 0, z: 60 + 90 * c(5) });
        a = Math.sin(Math.PI * share) * 0.32 * shut * smooth(wind / 0.2);
        if (z > 60) a = 0;
        dust.tint.setXYZW(i, 1, 0.75, 0.68, a);
      } else {
        const s = spark - 0.35 * c(1) ** 2;
        const life = 0.35 + 1.2 * c(2);
        const away = 160 + 620 * c(3);
        const [e, f] = [(c(4) - 0.5) * 2.4, (c(5) - 0.35) * 2.2];
        const at = (s2) => {
          const w = Math.max(0, s2);
          return [
            u.burstAt.value.x - away * w * (0.35 + 0.65 * c(6)),
            Math.max(1, u.burstAt.value.y + away * f * 0.5 * w - 490 * w * w),
            u.burstAt.value.z + away * e * 0.7 * w,
          ];
        };
        p.set(...at(s));
        q.set(...at(s - 0.028));
        a = s > 0 && s < life ? 1 - s / life : 0;
        dust.tint.setXYZW(i, 9, 4.2, 1.2, a);
      }
      if (a <= 0.002) {
        dust.mesh.setMatrixAt(i, none);
        continue;
      }
      // A square drawn long from p to q, its face to the camera.
      const along = q.clone().sub(p);
      const long = Math.max(0.5, along.length());
      along.normalize();
      const mid = p.clone().add(q).multiplyScalar(0.5);
      const to = eye.clone().sub(mid).normalize();
      const up = to.clone().cross(along).normalize();
      const out = along.clone().cross(up);
      o.matrix.makeBasis(
        along.multiplyScalar(long),
        up.multiplyScalar(now === 'wind' ? 0.7 : 0.9),
        out,
      );
      o.matrix.setPosition(mid);
      dust.mesh.setMatrixAt(i, o.matrix);
    }
    dust.mesh.instanceMatrix.needsUpdate = dust.tint.needsUpdate = true;
  }

  const fall = (t, [from, takes]) => {
    const s = (t - from) / takes;
    if (s <= 0) return TUNING.raised;
    if (s < 1) return TUNING.raised * (1 - s ** 2.4);
    // It lands hard and jumps once.
    const b = (s - 1) * takes;
    return b < 0.16 ? 5 * Math.sin((Math.PI * b) / 0.16) : 0;
  };
  /** How hard the ship shakes, 0 to 1: the camera may use it. */
  const shake = (t) => {
    const hit = (at, much, fades) => (t > at ? much * Math.exp(-(t - at) / fades) : 0);
    return (
      hit(TUNING.breach, 1, 0.45) +
      hit(TUNING.his[0] + TUNING.his[1], 0.6, 0.12) +
      hit(TUNING.blast, 0.9, 0.4)
    );
  };

  /** Sets everything for the second `t`, seen from `eye`, with him at `him` (on the floor). `way` is the sign of z it looks to. */
  function play(t, eye, him, way = 1) {
    const { every, dark } = TUNING.alarm;
    const beat = dark + (1 - dark) * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / every)) ** 1.6;
    const gone = t - TUNING.breach;
    const open = gone > 0;
    const flash = open ? Math.exp(-gone / 0.16) : 0;
    const spark = t - TUNING.blast;
    const bang =
      spark > 0
        ? Math.exp(-spark / 0.32) +
          0.16 * Math.exp(-spark / 2) * (0.6 + 0.4 * Math.sin(t * 43) * Math.sin(t * 27))
        : 0;
    // The hallway's own lamps hold on for a while after the pipe has burst.
    const dip = spark > 0 && spark < 1.1 ? 0.35 + 0.65 * (Math.sin(t * 71) > 0.1 ? 1 : 0.2) : 1;
    u.strip.value.setRGB(1.0, 0.075, 0.045).multiplyScalar(1.1 * (0.62 + 0.38 * beat) * dip);
    u.lamp.value.setRGB(1, 0.87, 0.76).multiplyScalar(0.62 * dip);
    u.beacon.value.setRGB(1, 0.09, 0.035).multiplyScalar(1.5);
    u.sky.value.setRGB(0.3, 0.48, 0.85).multiplyScalar(0.22);
    u.haze.value.setRGB(0.06, 0.009, 0.007).multiplyScalar(0.7 + 0.3 * beat);
    u.spin.value = (2 * Math.PI * t) / (every * 2);
    u.time.value = t;
    const down = 1 - fall(t, TUNING.his) / TUNING.raised;
    const blink = 0.62 + 0.38 * (Math.sin((2 * Math.PI * t) / 0.925) > -0.2 ? 1 : 0);
    signOn.value.setRGB(1, 0.075, 0.035).multiplyScalar(3.6 * blink);
    u.sign.value.setRGB(1, 0.075, 0.035).multiplyScalar(2.2 * blink * smooth(down * 1.4 - 0.4));
    // The room: its lamps die, and the sun comes in.
    const lamps = !open
      ? 1
      : gone < 0.7
        ? (Math.sin(gone * 60) > 0.2 ? 0.7 : 0.08) * (1 - gone / 0.7)
        : 0;
    u.roomLamp.value.setRGB(1, 0.98, 0.94).multiplyScalar(0.85 * lamps);
    u.sun.value.setRGB(1, 0.94, 0.86).multiplyScalar(open ? 1.25 : 0);
    u.red.value.setRGB(1, 0.06, 0.03).multiplyScalar(open ? 0.55 * (0.25 + 0.75 * beat) : 0);
    u.her.value.setRGB(1, 0.86, 0.66).multiplyScalar(0.8);
    u.open.value
      .setRGB(1, 0.98, 0.94)
      .multiplyScalar(0.75 * lamps * (1 - down))
      .addScalar(open ? 0.12 * (1 - down) : 0);
    u.glass.value.setRGB(0.62, 0.74, 1).multiplyScalar(0.34 * down);
    u.scorch.value = open ? 1 : 0;
    k.lit.value
      .setRGB(1, 0.98, 0.94)
      .multiplyScalar(0.55 * lamps)
      .add(new THREE.Color(0.2, 0.25, 0.36).multiplyScalar(open ? 1 : 0));
    const [i0, i1] = TUNING.ice;
    u.frost.value = clamp((t - i0) / (i1 - i0)) ** 0.55;
    u.breath.value =
      t > 5.6 && t < 41 && eye.z < him.z ? 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.1)) ** 2 : 0;
    u.him.value.copy(him);
    if (open && gone < 1) {
      u.burst.value.setRGB(1, 0.6, 0.3).multiplyScalar(10 * flash);
      u.burstAt.value.set(hx + 60, hy, hz);
    } else {
      u.burst.value.setRGB(1, 0.55, 0.22).multiplyScalar(4.5 * bang);
      u.burstAt.value.set(150, 175, play.blastZ);
    }

    his.position.y = fall(t, TUNING.his);
    hers.position.y = fall(t, TUNING.hers);
    const left = open ? clamp(1 - gone / (TUNING.empty - TUNING.breach)) ** 1.5 : 1;
    const on = Math.sin((2 * Math.PI * t) / 0.925) > -0.2;
    const share = Math.round(left * 100) / 100;
    air.show(`${share}${on || share > 0}`, share, on || share > 0);
    key.show(`${down > 0.95}${on}`, down > 0.95, on);

    // The hallway follows the camera.
    const inside = Math.abs(eye.x) < 180 && eye.z < D + 10;
    const top = D - LOOK.bay;
    const nearest = Math.round((eye.z + SPAN / 2 - top) / SPAN);
    stretches.forEach((g, i) => {
      const n = way > 0 ? nearest - 1 + i : nearest + 1 - i;
      g.visible = n <= 0;
      g.position.z = top + n * SPAN;
    });
    const reach = (TUNING.repeats - 1.5) * SPAN;
    last.visible = eye.z > -reach || way < 0;
    cap.position.z = eye.z + way * reach;
    cap.visible = cap.position.z < top && Math.abs(eye.x) < 700;
    side.visible = !inside && eye.x < -255;
    chamber.visible = his.visible = eye.z > -reach;
    sky.position.copy(eye);
    throwAll(t, eye);
    blow(t, eye);
    cable.play(t, open ? gone : 0);
  }
  play.blastZ = -1900;

  return { group, play, shake, look: k };
}

/** A strap on the lockers that points at the hole once the air has pulled it, and then hangs there without weight. */
function strap(THREE, k, group) {
  const parts = 26;
  const g = new THREE.BufferGeometry();
  const at = new Float32Array(parts * 2 * 3);
  g.setAttribute('position', new THREE.BufferAttribute(at, 3).setUsage(THREE.DynamicDrawUsage));
  const index = [];
  for (let i = 0; i < parts - 1; i++)
    index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  g.setIndex(index);
  const { T } = { T: k.T };
  const m = k.plain(
    k.u.sun
      .mul(T.vec3(0.5, 0.13, 0.02))
      .add(k.u.roomLamp.mul(T.vec3(0.4, 0.1, 0.02)))
      .add(k.u.red.mul(0.02)),
    {
      side: THREE.DoubleSide,
    },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  group.add(mesh);
  return {
    play(t, gone) {
      const pull = smooth(gone / 0.4);
      for (let i = 0; i < parts; i++) {
        const s = i / (parts - 1);
        // Before: it hangs. After: it floats out towards the hole and sways.
        const hang = [214, 208 - 150 * s, 212 + 5 * Math.sin(s * 9)];
        const sway = Math.sin(t * 0.55 + s * 4) * 15 * s + Math.sin(t * 0.83 + s * 7) * 6 * s;
        const wild =
          Math.sin(t * 31 + s * 9) * 16 * s * Math.exp(-Math.max(0, gone - 0.4) / 0.6) * pull;
        const flies = [
          214 - 185 * s ** 0.92,
          208 - 34 * s + sway + wild,
          212 + 74 * s + sway * 0.6 - wild,
        ];
        for (const [e, d] of [
          [0, -2.2],
          [1, 2.2],
        ]) {
          const twist = s * 5 + t * 0.12 * pull;
          at.set(
            [0, 1, 2].map(
              (n) =>
                hang[n] +
                (flies[n] - hang[n]) * pull +
                d * [0, Math.cos(twist), Math.sin(twist)][n],
            ),
            (i * 2 + e) * 3,
          );
        }
      }
      g.attributes.position.needsUpdate = true;
    },
  };
}
