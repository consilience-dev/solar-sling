import { TUNING as LOOK, look } from './look.js';
import { pieces, slices } from './pieces.js';

/** The hallway, the sealed door and the great hall that the laser sliced open, at any second. Centimetres; he runs towards +z. */
export const TUNING = {
  /** The laser passes the middle of the hall; the air is gone (s). It moves this fast along the ship (cm/s). */
  breach: 1.32,
  empty: 3.3,
  laser: {
    speed: -4200,
    from: 0.2,
    till: 3.2,
    wide: 210,
    reach: 6,
    high: 9000,
    z: 700,
    lean: [0.22, 0.1],
  },
  /** From when each door falls, and how long it takes (s). */
  his: [2.42, 0.4],
  hers: [2.2, 0.4],
  /** A pipe bursts in the hallway behind him (s), this far behind where he is then (cm). */
  blast: 44.4,
  raised: 312,
  alarm: { every: 1.85, dark: 0.3 },
  /** Melted edges cool by this share (s), first fast and then slowly. */
  cools: [3.5, 26],
  /** Ice on the glass: from, to (s). */
  ice: [3.6, 26],
  /** This many repeats of the hallway stand round the camera. */
  repeats: 7,
  /** The middle of the open hall (cm). */
  middle: [0, 150, 700],
  /** What stays is slow in the end (cm/s). This share of all things stays. */
  drift: 14,
  stays: 0.4,
  /** What floats comes no nearer to the camera than this, or it is not drawn (cm). */
  clear: 260,
  scraps: 640,
  /** The long walls of the hall are drawn in this many parts. */
  slices: 14,
};
const D = LOOK.door;
const SPAN = LOOK.bay * 3;
const FAR = 1320;
const THICK = 34;
const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};
const clamp = (x) => Math.min(1, Math.max(0, x));
const PUFFS = 230;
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

/** What the glass itself says, in thin light letters. Pressure in kilopascals. */
function notice(g, kpa, shut, on) {
  const [w, h] = [1440, 190];
  const ink = kpa > 60 ? '#a9d8ef' : '#ffb27a';
  g.fillStyle = g.strokeStyle = ink;
  g.textBaseline = 'alphabetic';
  g.lineWidth = 3;
  g.globalAlpha = 0.55;
  g.beginPath();
  g.moveTo(0, h - 8);
  g.lineTo(w, h - 8);
  g.stroke();
  g.globalAlpha = 1;
  g.textAlign = 'left';
  g.font = `500 62px ${FACE}`;
  g.fillText(kpa > 60 ? 'Main hall' : 'No life support beyond this door', 0, 74);
  g.globalAlpha = 0.72;
  g.font = `400 44px ${FACE}`;
  g.fillText(shut ? 'Door sealed.  Decks 1 to 9 open to space' : 'Door open', 0, 146);
  g.textAlign = 'right';
  g.fillText('kPa', w, 146);
  g.globalAlpha = on ? 1 : 0.6;
  g.font = `500 84px ${FACE}`;
  g.fillText(kpa.toFixed(1), w - 96, 146);
  g.globalAlpha = 1;
}
/** The ship from above, and which of its crossings are open. */
function plan(g, cut, on) {
  g.fillStyle = '#04060a';
  g.fillRect(0, 0, 320, 640);
  const hullOf = (pts) => {
    g.beginPath();
    for (const [x, y] of pts) g.lineTo(x, y);
    g.closePath();
    g.stroke();
  };
  g.lineWidth = 5;
  g.strokeStyle = '#7fb4cf';
  g.globalAlpha = 0.9;
  hullOf([
    [160, 24],
    [196, 90],
    [204, 560],
    [186, 612],
    [134, 612],
    [116, 560],
    [124, 90],
  ]);
  hullOf([
    [62, 150],
    [88, 200],
    [94, 470],
    [52, 470],
    [44, 200],
  ]);
  hullOf([
    [258, 230],
    [282, 280],
    [286, 540],
    [230, 540],
    [232, 280],
  ]);
  for (let i = 0; i < 9; i++) {
    const y = 210 + i * 34;
    const gone = cut * 9 > i;
    g.strokeStyle = gone ? '#ff4a2c' : '#7fb4cf';
    g.globalAlpha = gone && !on ? 0.35 : 0.9;
    g.lineWidth = 7;
    for (const [a, b] of gone
      ? [
          [96, 142],
          [178, 228],
        ]
      : [[96, 228]]) {
      g.beginPath();
      g.moveTo(a, y);
      g.lineTo(b, y);
      g.stroke();
    }
  }
  if (cut > 0) {
    g.globalAlpha = 0.95;
    g.strokeStyle = '#ff4a2c';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(166, 196);
    g.lineTo(152, 196 + 300 * cut);
    g.stroke();
  }
  g.globalAlpha = 1;
}
/** The state of the door. */
function lock(g, shut, on) {
  const ink = shut ? '#ff5a38' : '#9fd6f0';
  g.fillStyle = '#04060a';
  g.fillRect(0, 0, 320, 640);
  g.fillStyle = g.strokeStyle = ink;
  g.globalAlpha = on ? 1 : 0.5;
  g.lineWidth = 16;
  g.beginPath();
  const y = shut ? 0 : -34;
  g.moveTo(122, 270);
  g.lineTo(122, 206 + y);
  g.arc(160, 206 + y, 38, Math.PI, 0);
  g.lineTo(198, shut ? 270 : 210);
  g.stroke();
  g.fillRect(100, 262, 120, 96);
  g.globalAlpha = 0.9;
  g.textAlign = 'center';
  g.font = `500 46px ${FACE}`;
  g.fillText(shut ? 'Sealed' : 'Open', 160, 440);
  g.globalAlpha = 0.45;
  g.font = `400 32px ${FACE}`;
  g.fillText('Crossing 5', 160, 500);
  g.globalAlpha = 1;
}

export async function build(gfx, { base = './set/' } = {}) {
  const { THREE } = gfx;
  const k = look(gfx);
  const { u } = k;
  const files = await Promise.all(
    ['hall', 'end', 'room', 'before', 'loose'].map((f) => pieces(`${base}${f}.bin`, THREE)),
  );
  const [hallway, end, room, before, loose] = files;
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
    new THREE.PlaneGeometry(700, 520).translate(0, 205, 0),
    k.plain(u.haze, { side: THREE.DoubleSide }),
  );

  // The displays beside the door, and the notice in its glass.
  const map = drawn(THREE, 320, 640, plan);
  const key = drawn(THREE, 320, 640, lock);
  const words = drawn(THREE, 1440, 190, notice);
  const quad = (pts) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  };
  const both = { side: THREE.DoubleSide };
  // Seen from the hallway, +x is on the left.
  for (const [shown, s] of [
    [key.map, 1],
    [map.map, -1],
  ]) {
    const m = 235.5 * s;
    const z = D - 4.6;
    const pts = [
      [m + 16.5, 118, z],
      [m - 16.5, 118, z],
      [m - 16.5, 184, z],
      [m + 16.5, 184, z],
    ];
    show(quad(pts), k.screen(shown, white.mul(1.25), both), last);
  }

  // His door and hers, each with its glass.
  const his = new THREE.Group();
  const doorSkin = k.hall(most(end, 'door'), { end: true });
  show(of(end, 'door'), doorSkin, his);
  show(of(room, 'hisback'), k.room(most(room, 'hisback')), his);
  const pane = (z, breathes) => {
    const g = new THREE.PlaneGeometry(184, 110);
    g.translate(0, 155, 0);
    const m = new THREE.Mesh(g, k.glass(92, 100, 210, breathes));
    m.position.z = z;
    m.renderOrder = 6;
    return m;
  };
  his.add(pane(D + 9, true));
  const shine = T.uniform(new THREE.Color(1, 1, 1));
  const inGlass = {
    ...both,
    ...{ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
  };
  const line = show(
    quad([
      [80, 188.5, D + 8.6],
      [-80, 188.5, D + 8.6],
      [-80, 209 - 0.4, D + 8.6],
      [80, 209 - 0.4, D + 8.6],
    ]),
    k.screen(words.map, shine, inGlass),
    his,
  );
  line.renderOrder = 7;
  const hers = new THREE.Group();
  show(of(room, 'herdoor'), k.room(most(room, 'herdoor')), hers);
  hers.add(pane(FAR + THICK - 9, false));
  const chamber = new THREE.Group();
  for (const n of ['his', 'hers']) {
    const skin = k.room(most(room, n));
    for (const g of slices(of(room, n), TUNING.slices, THREE)) show(g, skin, chamber);
  }
  show(of(room, 'beyond'), k.room(most(room, 'beyond'), { home: true }), chamber);
  show(of(room, 'room_lamp'), bright(T.vec3(1, 0.78, 0.5), 1.5), chamber);
  show(of(room, 'room_red'), bright(u.red, 26), chamber);
  show(of(room, 'room_her'), bright(u.her, 3), chamber);
  chamber.add(hers);
  // The bridge and the roof, until they are gone.
  const whole = new THREE.Group();
  show(of(before, 'before'), k.room(most(before, 'before'), { was: true }), whole);
  show(of(before, 'before_lamp'), bright(u.roomLamp, 6), whole);
  group.add(chamber, his, whole);
  // The laser: three quads across one another, so that it is round from everywhere.
  const on = T.uniform(0);
  const { wide, reach, high, z: beamZ, lean } = TUNING.laser;
  const shaft = show(new THREE.PlaneGeometry(wide * 2 * reach, high), k.beam(on, reach));
  shaft.renderOrder = 4;
  const sky = k.heavens();
  group.add(sky);

  // Everything that is not bolted down.
  const skins = new Map();
  const [hx, hy, hz] = TUNING.middle;
  const flying = loose.head.things.map((d, i) => {
    if (!skins.has(d.mesh)) skins.set(d.mesh, k.loose(most(loose, d.mesh)));
    const mesh = show(of(loose, d.mesh), skins.get(d.mesh));
    const at = new THREE.Vector3(...d.at);
    const c = (n) => chance(i + 1, n) * 2 - 1;
    const piece = ['chunk', 'splinter', 'beam', 'cloth'].includes(d.kind);
    // The air goes where the roof was, and some of it down where the floor was.
    const down = chance(i, 12) < 0.22 ? -1 : 1;
    const out = new THREE.Vector3(-0.35 + c(3) * 0.55, down * (0.8 + 0.3 * c(4)), c(5) * 0.16);
    const stays = chance(i, 13) < TUNING.stays;
    return {
      ...{ mesh, at, piece, stays, kind: d.kind, out: out.normalize() },
      spin: new THREE.Vector3(c(6), c(7), c(8)).normalize(),
      starts: piece ? 0.02 + 0.1 * chance(i, 9) : 0.05 + 0.4 * chance(i, 9) * (2 / d.light),
      gains: piece ? 0.12 : 0.5 / d.light,
      fast: (piece ? 900 : 1250) * (0.5 + 0.8 * chance(i, 10)),
      // How far it gets before nothing pulls at it any more.
      stops: stays ? 420 + 1100 * chance(i, 14) : 90000,
      turns: (0.8 + 2.6 * chance(i, 11)) * (piece ? 0.8 : 1),
      slow: stays ? TUNING.drift * (0.3 + chance(i, 15)) : 0,
    };
  });

  const mist = k.puffs(PUFFS, false);
  const dust = k.puffs(260, true);
  group.add(mist.mesh, dust.mesh);
  const cloths = CLOTHS.map((c) => cloth(THREE, k, group, c));
  // Hundreds of small scraps that hang in the hall and catch the sun.
  const scrapKinds = Object.keys(loose.geometries).filter((n) => n.startsWith('chip_'));
  const scraps = scrapKinds.map((n) => {
    const m = new THREE.InstancedMesh(
      of(loose, n),
      k.loose(most(loose, n), { many: true }),
      Math.round(TUNING.scraps / scrapKinds.length),
    );
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
    return m;
  });

  const o = new THREE.Object3D();
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const none = new THREE.Matrix4().makeScale(0, 0, 0);

  function throwAll(t, eye) {
    const since = t - TUNING.breach;
    for (const f of flying) {
      const s = Math.max(0, since - f.starts);
      const { mesh, gains } = f;
      // It gathers speed, then it either flies off or is left behind, slowly turning.
      const pushed = f.fast * (s - gains * (1 - Math.exp(-s / gains)));
      const far = f.stops * (1 - Math.exp(-pushed / f.stops)) + f.slow * s;
      mesh.position.copy(f.at).addScaledVector(f.out, far);
      // The walls of the hall hold it in.
      const z = (mesh.position.z - hz) / 430;
      mesh.position.z =
        hz +
        430 *
          (Math.abs(z) < 0.7
            ? z
            : Math.sign(z) * (0.7 + 0.3 * Math.tanh((Math.abs(z) - 0.7) / 0.3)));
      mesh.quaternion.setFromAxisAngle(
        f.spin,
        f.turns * (1.7 * (1 - Math.exp(-s / 1.3)) + 0.07 * s),
      );
      mesh.visible =
        (since > 0 || !f.piece) &&
        far < 26000 &&
        mesh.position.distanceTo(eye) > TUNING.clear * (f.piece ? 1.5 : 0.5);
    }
    // The scraps burst out with the rest, and most stay.
    const go = Math.max(0, since - 0.05);
    scraps.forEach((m, k2) => {
      m.visible = since > 0;
      if (!m.visible) return;
      for (let i = 0; i < m.count; i++) {
        const c = (n) => chance(i + 900 + k2 * 400, n);
        const near = i % 3 === 0;
        const spread = 1 - Math.exp(-go * (0.8 + c(1)));
        p.set(
          (c(2) - 0.5) * (near ? 1700 : 7000) + (c(5) - 0.6) * 9 * go,
          150 + (c(3) - 0.5) * (near ? 1100 : 3400) * spread + (c(6) - 0.4) * 9 * go,
          190 + 1040 * c(4),
        );
        q.set(c(7) - 0.5, c(8) - 0.5, c(9) - 0.5).normalize();
        o.position.copy(p);
        o.quaternion.setFromAxisAngle(q, c(10) * 6 + go * (0.15 + 0.9 * c(11)) + 5 * spread);
        const size = 0.25 + 2.4 * c(12) ** 5;
        o.scale.setScalar(p.distanceTo(eye) < 130 ? 0 : size);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    });
  }

  /** Fire along the laser's way, then the air itself: white where it thins, rushing out. */
  function blow(t, eye) {
    const since = t - TUNING.breach;
    const windy = since > -0.7 && since < 3;
    mist.mesh.visible = dust.mesh.visible = windy;
    if (windy) {
      for (let i = 0; i < PUFFS; i++) {
        const c = (n) => chance(i + 31, n);
        const fire = i < 90;
        const hall = !fire && i % 5 === 0;
        const x = fire ? 2300 - 5200 * c(1) : (c(1) - 0.5) * 2600;
        const s = fire ? since - x / TUNING.laser.speed - 0.12 * c(11) : since - 0.1 - c(11) * 1.3;
        const life = fire ? 0.5 + 0.8 * c(2) : 0.8 + 0.7 * c(2);
        const share = s / life;
        if (share < 0 || share > 1) {
          mist.mesh.setMatrixAt(i, none);
          continue;
        }
        const up = c(3) < 0.78 ? 1 : -1;
        if (fire) {
          const side = c(4) < 0.5 ? 110 + 160 * c(5) : 1290 - 160 * c(5);
          p.set(x, -500 + 1500 * c(6), side);
          p.x -= 500 * share * c(7);
          p.y += up * 700 * share * share + 120 * share;
          p.z += (hz - side) * 0.55 * share;
        } else if (hall) {
          p.set(-200 + 400 * c(4), 30 + 330 * c(5), -500 * c(6) + 1000 * share ** 1.6);
        } else {
          p.set(x, 80 + 260 * (c(4) - 0.5), 150 + 1100 * c(5));
          p.x -= 900 * share ** 2 * c(6);
          p.y += up * 1700 * share ** 2;
        }
        o.position.copy(p);
        o.lookAt(eye);
        o.rotateZ(c(9) * 6 + share * 1.5);
        o.scale.setScalar((fire ? 170 : hall ? 120 : 260) * (0.5 + c(10)) * (0.55 + 1.3 * share));
        o.updateMatrix();
        mist.mesh.setMatrixAt(i, o.matrix);
        const a = Math.sin(Math.PI * share ** 0.6) ** 0.9;
        const heat = fire ? Math.max(0, 1 - share * 1.5) : 0;
        const near = Math.min(1, Math.max(0, (p.distanceTo(eye) - 160) / 300));
        mist.tint.setXYZW(
          i,
          0.3 + 8 * heat ** 2,
          0.34 + 2.6 * heat ** 2,
          0.4 + 0.45 * heat ** 2,
          near * a * (fire ? 0.62 : 0.13),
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
        p.set(-210 + 420 * c(3), 12 + 370 * c(4), Math.min(z, 60));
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
    u.haze.value.setRGB(0.06, 0.009, 0.007).multiplyScalar(0.7 + 0.3 * beat);
    u.spin.value = (2 * Math.PI * t) / (every * 2);
    u.time.value = t;
    const down = 1 - fall(t, TUNING.his) / TUNING.raised;
    u.sign.value.setRGB(1, 0.32, 0.2).multiplyScalar(0.5);
    // The hall: its lamps die, and the sun comes in.
    const lamps = !open
      ? 1
      : gone < 0.7
        ? (Math.sin(gone * 60) > 0.2 ? 0.7 : 0.08) * (1 - gone / 0.7)
        : 0;
    u.roomLamp.value.setRGB(1, 0.96, 0.9).multiplyScalar(0.8 * lamps);
    u.sun.value.setRGB(1, 0.94, 0.86).multiplyScalar(1.25 * smooth(gone / 0.35));
    u.red.value.setRGB(1, 0.06, 0.03).multiplyScalar(open ? 0.55 * (0.3 + 0.7 * beat) : 0);
    u.her.value.setRGB(1, 0.72, 0.43).multiplyScalar(2.6);
    u.open.value
      .setRGB(1, 0.98, 0.94)
      .multiplyScalar(0.75 * lamps * (1 - down))
      .addScalar(open ? 0.12 * (1 - down) : 0);
    u.glass.value.setRGB(0.62, 0.74, 1).multiplyScalar(0.3 * down);
    u.scorch.value = open ? 1 : 0;
    const [c0, c1] = TUNING.cools;
    u.heat.value = open ? 0.55 * Math.exp(-gone / c0) + 0.45 * Math.exp(-gone / c1) : 0;
    k.lit.value
      .setRGB(1, 0.98, 0.94)
      .multiplyScalar(0.55 * lamps)
      .add(new THREE.Color(0.2, 0.25, 0.36).multiplyScalar(open ? 1 : 0));
    const [i0, i1] = TUNING.ice;
    u.frost.value = clamp((t - i0) / (i1 - i0)) ** 0.55;
    u.breath.value =
      t > 5.6 && t < 41 && eye.z < him.z ? 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.1)) ** 2 : 0;
    u.him.value.copy(him);
    const { speed, from, till } = TUNING.laser;
    const shines = t > from && t < till ? 1 : 0;
    on.value = shines * (0.9 + 0.1 * Math.sin(t * 90));
    shaft.visible = shines > 0;
    const bx = speed * gone;
    shaft.position.set(bx, 200, beamZ);
    // It leans, and turns its flat side to the camera.
    o.position.copy(shaft.position);
    q.set(lean[0], 1, lean[1]).normalize();
    p.copy(eye).sub(shaft.position);
    p.addScaledVector(q, -p.dot(q)).normalize();
    o.matrix.makeBasis(q.clone().cross(p), q, p);
    shaft.quaternion.setFromRotationMatrix(o.matrix);
    if (shines) {
      u.burst.value.setRGB(1, 0.42, 0.2).multiplyScalar(26);
      u.burstAt.value.set(bx, 300, beamZ);
    } else {
      u.burst.value.setRGB(1, 0.55, 0.22).multiplyScalar(4.5 * bang + 0 * flash);
      u.burstAt.value.set(180, 210, play.blastZ);
    }

    his.position.y = fall(t, TUNING.his);
    hers.position.y = fall(t, TUNING.hers);
    const left = open ? clamp(1 - gone / (TUNING.empty - TUNING.breach)) ** 2.5 : 1;
    const on2 = Math.sin((2 * Math.PI * t) / 1.85) > -0.5;
    const kpa = Math.round(left * 1013) / 10;
    words.show(`${kpa}${on2}${down > 0.95}`, kpa, down > 0.95, on2);
    // Letters in glass are seen from his side, and faintly from behind.
    shine.value.setScalar(eye.z < D ? 0.85 : 0.35);
    const sliced = Math.round(clamp((gone + 0.4) / 1.6) * 9) / 9;
    map.show(`${sliced}${on2}`, sliced, on2);
    key.show(`${down > 0.95}${on2}`, down > 0.95, on2);

    // The hallway follows the camera.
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
    cap.visible = cap.position.z < top;
    whole.visible = gone < 0.03;
    chamber.visible = his.visible = eye.z > -reach;
    sky.position.copy(eye);
    throwAll(t, eye);
    blow(t, eye);
    for (const c of cloths) c.play(t, Math.max(0, gone));
  }
  play.blastZ = -1900;

  return { group, play, shake, look: k };
}

/**
 * Pieces of cloth that are caught by one edge. Before the laser they hang; then the air pulls them out, and without
 * weight they sway there for good. `at` is where they are caught, `flies` where they point, `wide` and `long` in cm.
 */
const CLOTHS = [
  { at: [205, 330, 104], flies: [-0.86, 0.02, 0.42], wide: 15, long: 330, ink: [0.5, 0.13, 0.02] },
  { at: [-246, 312, 112], flies: [-0.5, 0.7, 0.45], wide: 34, long: 260, ink: [0.3, 0.32, 0.34] },
  {
    at: [470, 760, 1240],
    flies: [-0.62, -0.35, -0.6],
    wide: 190,
    long: 520,
    ink: [0.42, 0.11, 0.02],
  },
  {
    at: [-620, 380, 1230],
    flies: [-0.7, 0.5, -0.45],
    wide: 120,
    long: 400,
    ink: [0.33, 0.35, 0.37],
  },
  {
    at: [-760, 900, 190],
    flies: [-0.55, 0.35, 0.7],
    wide: 170,
    long: 560,
    ink: [0.05, 0.075, 0.13],
  },
];
function cloth(THREE, k, group, { at, flies, wide, long, ink }) {
  const [na, nb] = [Math.max(3, Math.round(wide / 12)), 34];
  const g = new THREE.PlaneGeometry(1, 1, na, nb);
  const pos = g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const mesh = new THREE.Mesh(g, k.fabric(ink));
  mesh.frustumCulled = false;
  group.add(mesh);
  const way = new THREE.Vector3(...flies).normalize();
  const side = new THREE.Vector3(1, 0, 0);
  const out = way
    .clone()
    .cross(new THREE.Vector3(0, 1, 0))
    .normalize();
  const lift = out.clone().cross(way);
  const q = at[0] * 0.37 + at[1];
  return {
    play(t, gone) {
      const pull = smooth(gone / 0.5);
      const wild = pull * Math.exp(-Math.max(0, gone - 0.3) / 0.9);
      for (let i = 0; i <= nb; i++) {
        const s = i / nb;
        // Along the cloth: big slow waves, and a hard flutter while the air rushes.
        const w1 = Math.sin(t * 0.42 - s * 4.2 + q) * 0.13 * s;
        const w2 = Math.sin(t * 0.71 - s * 7.5 + q * 2) * 0.05 * s;
        const w3 = Math.sin(t * 34 - s * 17 + q) * 0.05 * s * wild;
        const twist = (s * 1.9 * Math.sin(q) + Math.sin(t * 0.23 + q) * 0.7 * s) * pull;
        for (let j = 0; j <= na; j++) {
          const a = j / na - 0.5;
          const x = a * wide * (1 - 0.35 * s * Math.sin(q * 3) ** 2);
          const fold =
            Math.sin(a * 9 + s * 5 + q + t * 0.3) * wide * 0.07 * (0.3 + s) +
            Math.sin(a * 21 - s * 13 + t * 0.5) * wide * 0.018;
          const n = (i * (na + 1) + j) * 3;
          // The torn end is not straight.
          const e = long * (s + (i === nb ? 0.05 * Math.sin(j * 5.1 + q) : 0));
          for (let c = 0; c < 3; c++) {
            const [sd, ot, lf, wy] = [side, out, lift, way].map((v) => v.getComponent(c));
            const hang = at[c] + (c === 0 ? x : 0) - (c === 1 ? e : 0) + (c === 2 ? fold : 0);
            const fly =
              at[c] +
              wy * e +
              ot * (long * (w1 + w3) + fold * Math.cos(twist) + x * Math.sin(twist)) +
              lf * (long * (w2 + w3 * 0.6) + x * Math.cos(twist) * 0.9 - fold * Math.sin(twist)) +
              sd * x * 0.05;
            pos.array[n + c] = hang + (fly - hang) * pull;
          }
        }
      }
      pos.needsUpdate = true;
    },
  };
}
