import { besideFace, HIS } from './beside.js';
import { consoles } from './consoles.js';
import { damage, TUNING as HARM } from './damage.js';
import { edge } from './edge.js';
import { girder } from './girder.js';
import { blackout } from './lit.js';
import { TUNING as LOOK, look } from './look.js';
import { melt } from './melt.js';
import { mirror } from './mirror.js';
import { nightSky } from './night-sky.js';
import { pieces, rims, slices } from './pieces.js';
import { remains } from './remains.js';
import { onFloor } from './stands.js';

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
  /** From when each door is driven across its opening from the side, and how long it takes (s). It stops dead. */
  his: [2.62, 0.2],
  hers: [2.4, 0.2],
  /** How far it stands to the side while it is open (cm). */
  aside: 420,
  /** Four bolts then shoot into it: how long after, how long it takes (s), how far, at which heights and how thick (cm). */
  bolts: { after: 0.05, takes: 0.07, far: 34, x: 212, high: [46, 226], thick: 4.6 },
  /** A pipe bursts in the hallway behind him (s), this far behind where he is then (cm). */
  blast: 44.4,
  alarm: { every: 1.85, dark: 0.3 },
  /** After the blast this share of the hallway's lamps is out for good. */
  dead: 0.5,
  /** The front of the glass in his door and hers (cm). */
  panes: [48.2, 1352.8],
  /** Melted edges cool by this share (s), first fast and then slowly. */
  cools: [4.5, 14],
  /** Ice on the glass: from, to (s). */
  ice: [3.6, 26],
  /** This many repeats of the hallway stand round the camera. */
  repeats: 7,
  /** The middle of the open hall (cm). */
  middle: [0, 150, 700],
  /** What stays is slow in the end (cm/s). This share of all things stays. */
  drift: 14,
  /** The air that rushes out: how wide and long a shred of it is (cm). */
  shred: [210, 620],
  stays: 0.4,
  /** What floats comes no nearer to the camera than this, or it is not drawn (cm). */
  clear: 330,
  scraps: 640,
  /** The long walls of the hall are drawn in this many parts. */
  slices: 14,
};
const D = LOOK.door;
const SPAN = LOOK.bay * 3;
const THICK = 34;
/** The torn floors reach back over and under the hallway: this much of them would stand in it. */
const inHallway = (x, y, z) =>
  (z < D - 2 && Math.abs(x) < 312 && y > -40 && y < 424) ||
  // No cable hangs before his window: the two must see each other.
  (z > D + THICK + 14 && Math.abs(x) < 125 && y > 84 && y < 250);
const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};
const clamp = (x) => Math.min(1, Math.max(0, x));
const PUFFS = 230;
/** What light reaches the bolts of the door: as solid() of look.js wants it. */
const BOLTS = [0.25, 0.3, 0.14, 0.06];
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

/** The triangles of a lamp's mesh that lie wholly before `z`. */
function upTo(THREE, mesh, z) {
  const g = mesh.index ? mesh.toNonIndexed() : mesh;
  const p = g.attributes.position.array;
  const at = [];
  for (let i = 0; i < p.length; i += 9)
    if (Math.max(p[i + 2], p[i + 5], p[i + 8]) < z) at.push(...p.subarray(i, i + 9));
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  return o;
}

/** `marks` and `breath` come from hands.js. */
export async function build(gfx, { base = './set/', marks, breath } = {}) {
  const { THREE } = gfx;
  const k = look(gfx);
  const { u } = k;
  const files = await Promise.all(
    ['hall', 'end', 'room', 'whole', 'loose'].map((f) => pieces(`${base}${f}.bin`, THREE)),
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
  const burns = k.ribs(T.positionWorld.z).mul(k.alive(T.positionWorld.z));
  const paint = {
    hall: k.hall(most(hallway, 'hall')),
    deck: k.hall(most(hallway, 'deck'), { deck: true }),
    strip: bright(u.strip.mul(burns), 5),
    lamp: bright(u.lamp.mul(k.alive(T.positionWorld.z)), 5),
    beacon: bright(u.beacon.mul(k.alive(T.positionWorld.z)), 9),
    screen: k.readouts(u.strip.mul(k.alive(T.positionWorld.z)), consoles(THREE)),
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
  // The tube of the rib where the last bay begins: the files hold only its light. The stretches have the same one.
  show(upTo(THREE, of(hallway, 'hall_strip'), 20 - SPAN), paint.strip, last).position.z =
    D - LOOK.bay + SPAN;
  group.add(last);
  // The far end of his run: the same bay turned round, its door open, and nothing but white behind it.
  const doorway = new THREE.Group();
  show(of(end, 'end'), k.hall(most(end, 'end'), { end: true, far: true }), doorway);
  show(
    of(end, 'enddeck'),
    k.hall(most(end, 'enddeck'), { deck: true, end: true, far: true }),
    doorway,
  );
  show(new THREE.PlaneGeometry(420, 330).translate(0, 150, D + 20), bright(u.exit, 7), doorway);
  doorway.rotation.y = Math.PI;
  group.add(doorway);
  // Nothing shines through the seams of the hallway: a dark skin lies round it.
  const shell = show(
    k.tube(
      [
        [241, -14],
        [300, 150],
        [208, 418],
        [-208, 418],
        [-300, 150],
        [-241, -14],
      ],
      D - SPAN * 2,
      D + 3,
    ),
    k.plain(T.vec3(0.002), { side: THREE.DoubleSide }),
  );
  // The hallway goes on into its own haze.
  const cap = show(
    new THREE.PlaneGeometry(700, 520).translate(0, 205, 0),
    k.plain(u.haze, { side: THREE.DoubleSide }),
  );

  // The displays beside the door.
  const map = drawn(THREE, 320, 640, plan);
  const key = drawn(THREE, 320, 640, lock);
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
  const pane = (z, more) => {
    const g = new THREE.PlaneGeometry(184, 110);
    g.translate(0, 155, 0);
    const m = new THREE.Mesh(g, k.glass(92, 100, 210, more));
    m.position.z = z;
    m.renderOrder = 6;
    return m;
  };
  const [near, far] = TUNING.panes;
  // Only the window next to the camera mirrors: the other is too far away for it to show.
  const glare = mirror(gfx);
  const [pane1, pane2] = [
    pane(near, { marks, breath, mirror: glare.map }),
    pane(far, { mirror: glare.map, lit: 0.3 }),
  ];
  his.add(pane1);
  // The bolts wait in the bulkhead's housings.
  const { x: boltX, high: heights, thick } = TUNING.bolts;
  const bolts = [-1, 1].flatMap((side) =>
    heights.map((y) => {
      const g = new THREE.Group();
      const rod = new THREE.CylinderGeometry(thick, thick, 40, 28).rotateZ(Math.PI / 2);
      const tip = new THREE.CylinderGeometry(thick * 0.62, thick, 3.4, 28)
        .rotateZ((side * Math.PI) / 2)
        .translate(-side * 21.7, 0, 0);
      const mark = new THREE.CylinderGeometry(thick + 0.12, thick + 0.12, 3, 28)
        .rotateZ(Math.PI / 2)
        .translate(-side * 6, 0, 0);
      const skin = k.hall(1, { end: true });
      show(k.solid(rod, 'steel', BOLTS), skin, g);
      show(k.solid(tip, 'steel', BOLTS), skin, g);
      show(k.solid(mark, 'orange', BOLTS), skin, g);
      g.position.set(side * boltX, y, D - 5.2);
      last.add(g);
      return { g, side };
    }),
  );
  // What they go into, on the door.
  for (const side of [-1, 1])
    for (const y of heights) {
      const g = new THREE.BoxGeometry(17, 21, 9).translate(side * 177, y, D - 3);
      show(k.solid(g, 'frame'), k.hall(1, { end: true }), his);
    }
  const hers = new THREE.Group();
  show(of(room, 'herdoor'), k.room(most(room, 'herdoor')), hers);
  hers.add(pane2);
  const chamber = new THREE.Group();
  // Her lamp: a small box on the frame of her window.
  const [lampX, lampY, lampZ] = LOOK.battery;
  const lantern = new THREE.Group();
  show(
    k.solid(new THREE.BoxGeometry(18, 3, 8), 'frame', [0, 0.02, 0, 0]).translate(0, 5, 0),
    k.room(1, { home: true }),
    lantern,
  );
  show(new THREE.BoxGeometry(15, 7, 6), bright(u.battery, 5), lantern);
  lantern.position.set(lampX, lampY, lampZ);
  chamber.add(lantern);
  // The torn sides, which the whole hall stands in for until the laser comes.
  const torn = new THREE.Group();
  for (const n of ['his', 'hers']) {
    const skin = k.room(most(room, n), { rims: true });
    for (const g of slices(
      rims(of(room, n), THREE),
      TUNING.slices,
      THREE,
      n === 'his' ? inHallway : null,
    ))
      show(g, skin, torn);
  }
  torn.add(edge(gfx, k));
  // The thick lips and the drops of what melted, for the shots that ask for them.
  const melted = melt(gfx, k, [of(room, 'his'), of(room, 'hers')], inHallway);
  torn.add(melted.group);
  const beam = girder(gfx, k);
  torn.add(beam.group);
  show(of(room, 'beyond'), k.room(most(room, 'beyond'), { home: true }), chamber);
  const on1 = k.powered(T.positionWorld.z);
  show(of(room, 'room_lamp'), bright(T.vec3(1, 0.78, 0.5).mul(on1), 1.5), torn);
  show(of(room, 'room_red'), bright(u.red.mul(on1), 26), torn);
  show(of(room, 'room_her'), bright(u.her.mul(u.power), 3), chamber);
  chamber.add(hers, torn);
  // What keeps the sun off: the wreck, and both doors in their places.
  for (const n of ['his', 'hers', 'beyond', 'hisback', 'herdoor']) k.rays.cast(of(room, n));
  k.rays.cast(of(end, 'door'));
  // The Main Hall in one piece.
  const whole = new THREE.Group();
  for (const g of slices(of(before, 'whole'), TUNING.slices, THREE))
    show(g, k.room(most(before, 'whole'), { whole: true }), whole);
  show(of(before, 'whole_cool'), bright(u.roomLamp, 4), whole);
  show(of(before, 'whole_warm'), bright(u.roomWarm, 3.4), whole);
  show(of(before, 'whole_red'), bright(u.red, 26), whole);
  group.add(chamber, his, whole);
  // The laser: three quads across one another, so that it is round from everywhere.
  const on = T.uniform(0);
  const { wide, reach, high, z: beamZ, lean } = TUNING.laser;
  const shaft = show(new THREE.PlaneGeometry(wide * 2 * reach, high), k.beam(on, reach));
  shaft.renderOrder = 4;
  const sky = k.heavens();
  const abyss = under(THREE);
  group.add(sky);

  // Everything that is not bolted down.
  const skins = new Map();
  const hz = TUNING.middle[2];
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

  const harm = damage(gfx, k);
  const left = remains(gfx, k, loose, harm.printed);
  group.add(harm.group, left.group);
  const mist = k.puffs(PUFFS, false);
  const dust = k.puffs(260, true);
  group.add(mist.mesh, dust.mesh);
  /** The two panes, as far as the picture may show them. */
  const panes = TUNING.panes.map(
    (z) => new THREE.Box3(new THREE.Vector3(-96, 96, z - 5), new THREE.Vector3(96, 214, z + 5)),
  );
  const seen = new THREE.Frustum();
  const through = new THREE.Matrix4();
  const her = await someone(THREE, base);
  const waiting = await standing(THREE, base);
  group.add(her.mesh, waiting, abyss);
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
        since > 0 &&
        far < 26000 &&
        mesh.position.distanceTo(eye) > TUNING.clear * (f.piece ? 1.2 : 0.8);
    }
    // The scraps burst out with the rest, and most stay.
    const go = Math.max(0, since - 0.05);
    const outside = eye.z > HIS.pane;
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
        let size = 0.25 + 2.4 * c(12) ** 5;
        if (outside) size *= Math.min(1, Math.max(0, besideFace(p, eye) - 1) / 0.2);
        o.scale.setScalar(p.distanceTo(eye) < TUNING.clear || p.z > 1240 ? 0 : size);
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
        const size = (0.5 + c(10)) * (0.55 + 1.3 * share);
        if (fire || hall) {
          o.rotateZ(c(9) * 6 + share * 1.5);
          o.scale.setScalar((fire ? 170 : 120) * size);
        } else {
          // Torn into long shreds by the pull upwards, never a round ball.
          o.rotateZ((c(9) - 0.5) * 0.9 - 0.25 * share);
          o.scale.set(TUNING.shred[0] * size, TUNING.shred[1] * size * (1 + 1.4 * share), 1);
        }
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
          near * a * (fire ? 0.62 : hall ? 0.13 : 0.085),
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
        // Grains of dust, not lines: only paper, hair and cloth show how hard it blows.
        q.copy(p).add({ x: 0, y: 0, z: 5 + 12 * c(5) });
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

  /** How far a door is across its opening, 0 to 1: it gathers speed all the way and stops dead. */
  const driven = (t, [from, takes]) => clamp((t - from) / takes) ** 1.6;
  /** How hard the ship shakes, 0 to 1: the camera may use it. */
  const shake = (t) => {
    const hit = (at, much, fades) => (t > at ? much * Math.exp(-(t - at) / fades) : 0);
    return (
      hit(TUNING.breach, 1, 0.45) +
      hit(TUNING.his[0] + TUNING.his[1], 0.5, 0.12) +
      hit(TUNING.blast, 0.9, 0.4)
    );
  };

  /** Half a wave that begins at `from` and takes `long`. */
  const bump = (s, from, long) =>
    s > from && s < from + long ? Math.sin((Math.PI * (s - from)) / long) : 0;
  const tint = new THREE.Color();
  /** The doorway stands where one stretch of the hallway ends. */
  const doorwayAt = (z) => D - LOOK.bay * 2 + SPAN * Math.round((z - D + LOOK.bay * 2) / SPAN);
  /**
   * What `given` in play may change: `calm` 1 is a normal evening with white lamps; `power` and `battery` are the lamps
   * and the one small lamp on her side; `dead` the share of his lamps that are out, `fails` the second from which the rest go out; `exit` how bright the doorway at the
   * end is, and `exitAt` where (cm); `frost` the ice on the glass, 0 to 1;
   * `mirror` how strongly the glass mirrors and `prints` how strong the prints of hands on it are, 1 as usual; `cold`: no metal glows; `melt`: whether melted metal hangs from every cut edge; `cloth`: whether torn cloth hangs about; `sun` how strong the sunlight is, and `inside` how bright his
   * hallway looks, both 1 as usual, for the pictures from far outside.
   */
  const stateAt = (t) => ({
    calm: 0,
    melt: false,
    power: t < TUNING.breach + 0.6 ? 1 : 0,
    battery: t > TUNING.hers[0] ? 1 : 0,
    dead: t > TUNING.blast ? TUNING.dead : 0,
    ...{
      exit: 0,
      exitAt: -4000,
      frost: null,
      mirror: 1,
      prints: 1,
      sun: 1,
      inside: 1,
      flash: null,
      cold: false,
      cloth: true,
      glow: 0,
    },
    /** Whether she stands behind her window: true, or how far she stands to the side (cm), to be seen from there. */
    figure: false,
    /** How much warmer her lamp looks, 0 to 1: where the camera's eye is wide open, it would burn out to white. */
    warm: 0,
    /** Whether the planet's night side lies under the gap: its dark edge, a thin blue line and stars. */
    night: false,
    /** How much mist hangs in the light, 1 as usual. */
    mist: 1,
    /** Whether she stands in her open doorway. */
    waits: false,
  });

  /** Sets everything for the second `t`, seen from `eye`, with him at `him` (on the floor). `way` is the sign of z it looks to. */
  function play(t, eye, him, way = 1, given = {}) {
    const {
      calm,
      power,
      battery,
      dead,
      fails,
      exit,
      exitAt,
      frost,
      mirror,
      prints,
      sun,
      inside,
      cold,
      melt: melts,
      cloth: hangs,
      figure,
      night,
      warm,
      mist,
      glow,
      waits,
      flash: shot2,
    } = {
      ...stateAt(t),
      ...given,
    };
    const { every, dark } = TUNING.alarm;
    const beat = dark + (1 - dark) * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / every)) ** 1.6;
    const gone = t - TUNING.breach;
    const open = gone > 0;
    const spark = t - TUNING.blast;
    const bang =
      spark > 0
        ? Math.exp(-spark / 0.32) +
          0.16 * Math.exp(-spark / 2) * (0.75 + 0.25 * Math.sin(t * 9) * Math.sin(t * 5.3))
        : 0;
    // After the pipe has burst the lamps go down twice, slowly enough for the eye, and half of them stay dark.
    const dip = spark > 0 ? 1 - 0.8 * bump(spark, 0.12, 0.3) - 0.55 * bump(spark, 0.72, 0.3) : 1;
    const red = 1 - calm;
    u.strip.value.setRGB(1.0, 0.075, 0.045).multiplyScalar(1.1 * (0.62 + 0.38 * beat) * dip * red);
    u.strip.value.add(tint.setRGB(1, 0.9, 0.78).multiplyScalar(0.34 * calm));
    u.lamp.value.setRGB(1, 0.87, 0.76).multiplyScalar((0.62 + 0.75 * calm) * dip);
    u.beacon.value.setRGB(1, 0.09, 0.035).multiplyScalar(1.5 * red);
    u.haze.value.setRGB(0.06, 0.009, 0.007).multiplyScalar((0.7 + 0.3 * beat) * red);
    u.haze.value
      .add(tint.setRGB(0.03, 0.029, 0.028).multiplyScalar(calm))
      .multiplyScalar(mist * (k.thin ?? 1));
    u.dead.value = dead;
    u.black.value = blackout(t, fails);
    u.calm.value = calm;
    u.hit.value = t - HARM.struck < 9 ? t - HARM.struck : -9;
    u.mirror.value = mirror;
    u.prints.value = prints;
    // The broken lamp burns, and sinks and swells again once in a while, slowly enough not to read as a fault of the picture.
    const sick = Math.sin(t * 2.3) + Math.sin(t * 3.7 + 1) + Math.sin(t * 0.9 + 4);
    u.flicker.value = open && !calm ? 0.92 - 0.6 * smooth((sick - 1) / 1.3) : 1;
    u.power.value = power;
    u.battery.value.setRGB(1, 0.8 - 0.22 * warm, 0.58 - 0.3 * warm).multiplyScalar(3.0 * battery);
    u.exit.value.setRGB(1, 0.98, 0.94).multiplyScalar(exit);
    u.exitAt.value = exit > 0 ? doorwayAt(exitAt) : -1e6;
    doorway.visible = exit > 0;
    doorway.position.z = u.exitAt.value + D;
    u.spin.value = (2 * Math.PI * t) / (every * 2);
    u.time.value = t;
    const down = driven(t, TUNING.his);
    u.sign.value.setRGB(1, 0.32, 0.2).multiplyScalar(0.5);
    // The hall: its lamps die, and the sun comes in.
    const lamps = open ? clamp(1 - gone / 0.7) ** 2 : 1;
    u.roomLamp.value.setRGB(1, 0.96, 0.9).multiplyScalar(0.8 * lamps);
    u.roomWarm.value.setRGB(1, 0.68, 0.38).multiplyScalar(open ? 0 : 1.05);
    // `glow`: red light from outside comes through the glass roof.
    u.roomSky.value
      .setRGB(1, 0.92, 0.8)
      .lerp(tint.setRGB(1.5, 0.16, 0.07), glow)
      .multiplyScalar(open ? 0 : 0.8);
    u.sun.value.setRGB(1, 0.94, 0.86).multiplyScalar(sun * smooth(gone / 0.35));
    u.inside.value = inside;
    u.red.value.setRGB(1, 0.06, 0.03).multiplyScalar(0.55 * (0.3 + 0.7 * beat) * red);
    u.her.value.setRGB(1, 0.72, 0.43).multiplyScalar(2.6);
    u.open.value
      .setRGB(1, 0.98, 0.94)
      .multiplyScalar(0.75 * lamps * (1 - down))
      .addScalar(open ? 0.12 * (1 - down) : 0);
    u.glass.value.setRGB(0.62, 0.74, 1).multiplyScalar(0.3 * down);
    u.scorch.value = open ? 1 : 0;
    const [c0, c1] = TUNING.cools;
    u.heat.value = open && !cold ? 0.55 * Math.exp(-gone / c0) + 0.45 * Math.exp(-gone / c1) : 0;
    k.lit.value
      .setRGB(1, 0.98, 0.94)
      .multiplyScalar(0.55 * lamps)
      .add(new THREE.Color(0.2, 0.25, 0.36).multiplyScalar(open ? 1 : 0));
    const [i0, i1] = TUNING.ice;
    u.frost.value = frost ?? clamp((t - i0) / (i1 - i0)) ** 0.55;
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
    if (shot2) {
      // What bursts in the hall and lights him lights the hallway round him too.
      u.burst.value.copy(shot2.colour).multiplyScalar(shot2.much);
      u.burstAt.value.set(...shot2.at);
    } else if (shines) {
      u.burst.value.setRGB(1, 0.42, 0.2).multiplyScalar(26);
      u.burstAt.value.set(bx, 300, beamZ);
    } else {
      u.burst.value.setRGB(1, 0.38, 0.11).multiplyScalar(4.5 * bang);
      u.burstAt.value.set(180, 210, play.blastZ);
      // Sparks light the walls and him while they are brighter than what is left of the blast.
      const sparks = harm.flash(t, eye);
      if (sparks && sparks.much > 4.5 * bang) {
        u.burst.value.setRGB(1, 0.4, 0.13).multiplyScalar(sparks.much);
        u.burstAt.value.set(...sparks.at);
      }
    }

    his.position.x = (1 - down) * TUNING.aside;
    hers.position.x = (1 - driven(t, TUNING.hers)) * TUNING.aside;
    const shot = TUNING.bolts;
    const home = clamp((t - TUNING.his[0] - TUNING.his[1] - shot.after) / shot.takes);
    for (const { g, side } of bolts) g.position.x = side * (shot.x - shot.far * home);
    const on2 = Math.sin((2 * Math.PI * t) / 1.85) > -0.5;
    const sliced = Math.round(clamp((gone + 0.4) / 1.6) * 9) / 9;
    map.show(`${sliced}${on2}`, sliced, on2);
    key.show(`${down > 0.95}${on2}`, down > 0.95, on2);

    // The hallway follows the camera.
    const top = D - LOOK.bay;
    const nearest = Math.round((eye.z + SPAN / 2 - top) / SPAN);
    let nearDoor = false;
    stretches.forEach((g, i) => {
      const n = way > 0 ? nearest - 1 + i : nearest + 1 - i;
      const z = top + n * SPAN;
      g.visible = n <= 0 && z - SPAN > u.exitAt.value - 1;
      g.position.z = z;
      if (n >= 0) nearDoor = true;
    });
    const reach = (TUNING.repeats - 1.5) * SPAN;
    cap.position.z = eye.z + way * reach;
    cap.visible = way > 0 ? !nearDoor : cap.position.z > u.exitAt.value;
    whole.visible = gone < 0.03;
    torn.visible = !whole.visible;
    melted.group.visible = melts;
    beam.group.visible = melts;
    u.lipped.value = melts ? 1 : 0;
    melted.gone.value = Math.max(0, gone);
    beam.gone.value = Math.max(0, gone);
    last.visible = shell.visible = chamber.visible = nearDoor;
    his.visible = nearDoor && down > 0;
    hers.visible = driven(t, TUNING.hers) > 0;
    sky.position.copy(eye);
    throwAll(t, eye);
    blow(t, eye);
    harm.play(t, eye);
    left.play(t);
    her.mesh.visible = figure !== false;
    abyss.visible = night;
    if (figure !== false) her.play(t, eye, figure === true ? 0 : figure);
    waiting.visible = waits;
    for (const c of cloths) {
      c.mesh.visible = hangs && !whole.visible;
      if (c.mesh.visible) c.play(t, Math.max(0, gone));
    }
  }
  play.blastZ = -1900;

  /** Draws what the window next to the camera mirrors. Goes before the picture itself. */
  function reflect(stage) {
    k.rays.draw(stage.renderer);
    const { camera } = stage;
    // A pane that the picture does not show mirrors nothing.
    if (!u.mirror.value) return;
    const first = Math.abs(camera.position.z - near) < Math.abs(camera.position.z - far);
    const [z, door] = first ? [near, his] : [far, hers];
    seen.setFromProjectionMatrix(
      through.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    if (door.visible && seen.intersectsBox(panes[first ? 0 : 1]))
      glare.draw(stage, z, [pane1, pane2]);
  }
  /** `much`: how soft the glass shows what it mirrors, see mirror.js. Only for a camera on the other side of the glass than he. */
  const soften = (much) => {
    glare.soft.value = much;
  };
  return { group, whole, before, play, shake, reflect, soften, look: k };
}

/** From her hair to her soles (cm), where both lie in the picture of her (shares of its height, from the top), and where she stands. */
const STANDS = { tall: 175, head: 0.062, feet: 0.951, x: 10, z: 1330 };

/** Her in the open doorway, small and against the light: a picture of her, as she is never larger than a finger in 18. */
async function standing(THREE, base) {
  const map = await new THREE.TextureLoader().loadAsync(`${base}plates/18-mira-cutout.png`);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const { tall, head, feet, x, z } = STANDS;
  const { high, middle } = onFloor(tall, head, feet);
  const o = new THREE.Mesh(
    new THREE.PlaneGeometry(high / 2, high),
    new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, color: new THREE.Color(0.58, 1.12, 1.06) }),
  );
  o.position.set(x, middle, z);
  o.rotation.y = Math.PI;
  o.visible = false;
  return o;
}

/**
 * The night side of the planet, as the pictures outside show it, far behind the torn hall: how far (cm), the height it covers
 * (degrees), what nightSky() is told, and how bright it is.
 */
const NIGHT = {
  ...{ far: 30000, covers: 62, at: [0, 165, 700], dots: [2048, 1024], bright: 1 },
  view: { fov: 24, low: 0.12, tilt: -0.14 },
};
function under(THREE) {
  const { far, covers, at, dots, bright, view } = NIGHT;
  const map = new THREE.CanvasTexture(nightSky(...dots, view));
  map.colorSpace = THREE.SRGBColorSpace;
  const high = 2 * far * Math.tan((covers * Math.PI) / 360);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry((high * dots[0]) / dots[1], high),
    new THREE.MeshBasicMaterial({
      map,
      color: new THREE.Color().setScalar(bright),
      depthWrite: false,
    }),
  );
  m.position.set(at[0] + far, at[1], at[2]);
  m.rotation.y = -Math.PI / 2;
  m.renderOrder = -8;
  m.visible = false;
  return m;
}

/**
 * Her behind her window, from so far away that she is only a dark shape before the light. It is the outline of the real one,
 * and never quite still: `sway` is how far her weight goes from side to side (cm) and how fast.
 */
const FIGURE = {
  file: 'mira-window-outline.png',
  ...{ high: 90, wide: 67.5, low: 88, x: 0, z: 1380 },
  ink: [0.035, 0.028, 0.026],
  sway: { far: 0.9, rate: 0.9, leans: 0.006 },
};
async function someone(THREE, base) {
  const { file, high, wide, low, x, z, ink, sway } = FIGURE;
  const map = await new THREE.TextureLoader().loadAsync(`${base}plates/${file}`);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(wide, high).translate(0, high / 2, 0),
    new THREE.MeshBasicMaterial({
      map,
      // Single hairs at the rim: a soft edge, and never a hard cut.
      transparent: true,
      depthWrite: false,
      color: new THREE.Color(...ink),
    }),
  );
  mesh.rotation.y = Math.PI;
  mesh.visible = false;
  /** At second `t`, turned to `eye`, so far `aside`. */
  const play = (t, eye, aside) => {
    const s = Math.sin(t * sway.rate);
    mesh.position.set(x + aside + sway.far * s, low, z);
    mesh.rotation.y = Math.atan2(eye.x - mesh.position.x, eye.z - z);
    mesh.rotation.z = sway.leans * s;
  };
  return { mesh, play };
}

/**
 * Pieces of cloth that are caught by one edge. Before the laser they hang; then the air pulls them out, and without
 * weight they sway there for good. `at` is where they are caught, `flies` where they point, `wide` and `long` in cm.
 */
const CLOTHS = [
  { at: [205, 330, 104], flies: [-0.86, 0.02, 0.42], wide: 15, long: 330, ink: [0.2, 0.07, 0.03] },
  { at: [-246, 312, 112], flies: [-0.5, 0.7, 0.45], wide: 34, long: 260, ink: [0.3, 0.32, 0.34] },
  {
    at: [470, 760, 1240],
    flies: [-0.62, -0.35, -0.6],
    wide: 190,
    long: 520,
    ink: [0.15, 0.05, 0.02],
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
  const pos = g.attributes.position;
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
  /** Its four directions, once for each axis: play() goes through them for every point of the cloth. */
  const ways = [side, out, lift, way].map((v) => v.toArray());
  const q = at[0] * 0.37 + at[1];
  return {
    mesh,
    play(t, gone) {
      const pull = smooth(gone / 0.5);
      const wild = pull * Math.exp(-Math.max(0, gone - 0.3) / 0.9);
      // While the air rushes out it is pulled straight; only then come slow waves.
      const slack = 1 - Math.exp(-((gone / 2.2) ** 2));
      for (let i = 0; i <= nb; i++) {
        const s = i / nb;
        // Along the cloth: big slow waves, and a hard flutter while the air rushes.
        const w1 = Math.sin(t * 0.42 - s * 4.2 + q) * 0.13 * s * slack;
        const w2 = Math.sin(t * 0.71 - s * 7.5 + q * 2) * 0.05 * s * slack;
        const w3 = Math.sin(t * 61 - s * 26 + q) * 0.018 * s * wild;
        const twist = (s * 1.9 * Math.sin(q) + Math.sin(t * 0.23 + q) * 0.7 * s) * pull * slack;
        const [sin, cos] = [Math.sin(twist), Math.cos(twist)];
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
            const hang = at[c] + (c === 0 ? x : 0) - (c === 1 ? e : 0) + (c === 2 ? fold : 0);
            const fly =
              at[c] +
              ways[3][c] * e +
              ways[1][c] * (long * (w1 + w3) + fold * cos + x * sin) +
              ways[2][c] * (long * (w2 + w3 * 0.6) + x * cos * 0.9 - fold * sin) +
              ways[0][c] * x * 0.05;
            pos.array[n + c] = hang + (fly - hang) * pull;
          }
        }
      }
      pos.needsUpdate = true;
    },
  };
}
