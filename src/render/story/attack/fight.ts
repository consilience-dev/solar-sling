import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LatheGeometry,
  type Material,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  TorusGeometry,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { hull, rib } from '../study/armour';
import { CLAW } from '../study/enemy-ship';
import { plating } from '../study/hull';
import { FIGHT } from './fight-script';
import { clamp01, clawPose, SHIELD, shipPose, smooth, WHEN } from './script';

/**
 * The fight, as a sketch: guns on the Titan, small shots both ways, and where they end on the two shields. Every shot
 * is worked out from the time alone. Nothing else needs this file: without it the ship has no guns.
 */
const TUNING = {
  /** Her guns, in the ship's own frame: where she always had them, only that these turn. */
  guns: {
    at: [
      [0, 1.4, -6.6, 1.15],
      [0, 1.1, -14, 0.85],
      [-4.35, 0.62, -4, 1.15],
      [3.9, 0.62, -3, 0.95],
      [3.9, 0.85, 2.2, 1.05],
    ],
    /** Where the barrels turn up and down, how far out they reach, how far apart they are, and how far they kick back. */
    ...{ hinge: 0.32, front: 0.4, reach: 1.9, apart: 0.19, kick: 0.24, back: 0.16 },
    /** Seconds between two shots of a gun, how many come in a row, and how long it waits then. */
    ...{ each: 0.13, row: 6, rest: 0.42 },
    ...{ fast: 520, size: 0.05, flash: [0.32, 0.045] },
  },
  theirs: {
    ...{ each: 0.075, fast: 420, size: 0.09 },
    /** Which part of them flies past her, and how far. */
    ...{ miss: 0.2, wide: 16 },
    /** Where on her they aim, as a box round her middle. */
    box: [3.4, 1.4, 15],
    flash: [0.6, 0.06],
  },
  claw: { shield: 1.16, flash: [9, 0.1] },
  /** How long a hit is seen, on her shield and on its. */
  lasts: { ours: 0.95, theirs: 0.6 },
  /** The strength that her shield has left when the fight starts and when it ends. */
  worn: [0.35, 1],
  /** How brightly a hit lights her plates, and how fast that fades. */
  lamp: { bright: 95, fade: 11, out: 0.6 },
};
/** So many hits show at once. The same numbers stand in lay.glsl. */
export const HITS = { ours: 12, theirs: 8 } as const;

interface Hit {
  t: number;
  at: Vector3;
}
interface Shot {
  from: number;
  at: Vector3;
  go: Vector3;
  life: number;
  size: number;
  /** 0 is ours, 1 is theirs, 2 and 3 are their flashes, which stand still. */
  kind: number;
}
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Where a line first meets an egg, as a share of `way`, or null. */
export function meets(from: Vector3, way: Vector3, mid: Vector3, r: Vector3): number | null {
  const [o, d] = [from.clone().sub(mid).divide(r), way.clone().divide(r)];
  const [a, b, c] = [d.dot(d), o.dot(d), o.dot(o) - 1];
  const h = b * b - a * c;
  return h < 0 ? null : (-b - Math.sqrt(h)) / a;
}

/** Every shot of the fight, and every place where one ends. Her own are told in the ship's frame, theirs in the world. */
export function volleys(): { shots: Shot[]; ours: Hit[]; theirs: Hit[]; fired: number[][] } {
  const rng = makeRng(derive(0, 'attack-fight'));
  const [shots, ours, theirs]: [Shot[], Hit[], Hit[]] = [[], [], []];
  const [ship, inverse, way] = [new Matrix4(), new Matrix4(), new Quaternion()];
  const claw = v(0, 0, 0);
  const { guns, theirs: red, claw: its } = TUNING;
  const far = v(1, 1, 1).multiplyScalar(CLAW.r * its.shield);
  const onClaw = (t: number) => {
    clawPose(t, claw, way);
    const a = CLAW.open + rng.float() * (2 * Math.PI - 2 * CLAW.open);
    return v(Math.sin(a), Math.cos(a), 0).multiplyScalar(CLAW.r).applyQuaternion(way).add(claw);
  };
  const flash = (t: number, at: Vector3, [size, life]: number[], kind: number) =>
    shots.push({ from: t, at, go: v(0, 0, 0), life: life!, size: size!, kind });
  // Shots are already on their way as the fight is first seen.
  const early = FIGHT.from - 2;
  const fired = guns.at.map((_, i) => {
    const times: number[] = [];
    const whole = guns.each * guns.row + guns.rest;
    for (let t = early + (i * whole) / 2.7; t < FIGHT.until; t += whole)
      for (let k = 0; k < guns.row; k++) times.push(t + k * guns.each);
    times.forEach((t, k) => {
      const muzzle = muzzleOf(i, k % 2, t).applyMatrix4(shipPose(t, ship));
      const to = onClaw(t).sub(muzzle);
      const s = meets(muzzle, to, claw, far);
      if (s === null) return;
      const long = to.length();
      const life = (s * long) / guns.fast;
      const go = to.multiplyScalar(guns.fast / long);
      shots.push({ from: t, at: muzzle, go, life, size: guns.size, kind: 0 });
      flash(t, muzzle, guns.flash, 2);
      const end = muzzle.clone().addScaledVector(go, life);
      flash(t + life, end, its.flash, 2);
      theirs.push({ t: t + life, at: end.clone().sub(claw) });
    });
    return times;
  });
  for (let t = early; t < FIGHT.until; t += red.each * (0.4 + 1.2 * rng.float())) {
    const from = onClaw(t);
    const [a, b, c] = [rng.float(), rng.float(), rng.float()].map((x) => 2 * x - 1);
    const aim = v(a! * red.box[0]!, b! * red.box[1]!, c! * red.box[2]!).applyMatrix4(
      shipPose(t, ship),
    );
    if (rng.float() < red.miss)
      aim.y += red.wide * (0.6 + rng.float()) * (rng.float() < 0.75 ? 1 : -1);
    const to = aim.sub(from);
    const long = to.length();
    const go = to.clone().multiplyScalar(red.fast / long);
    // The egg turns with the ship, so the shot is turned back into its frame.
    const lands = t + long / red.fast;
    inverse.copy(shipPose(lands, ship)).invert();
    const [o, d] = [from.clone().applyMatrix4(inverse), go.clone().transformDirection(inverse)];
    const s = meets(o, d.multiplyScalar(red.fast), SHIELD.at, SHIELD.r);
    const life = s ?? (long / red.fast) * 1.5;
    shots.push({ from: t, at: from, go, life, size: red.size, kind: 1 });
    if (s === null) continue;
    ours.push({ t: t + s, at: o.addScaledVector(d, s) });
    flash(t + s, from.clone().addScaledVector(go, s), red.flash, 3);
  }
  for (const h of [ours, theirs]) h.sort((x, y) => x.t - y.t);
  return { shots, ours, theirs, fired };
}

const aimAt = v(0, 0, 0);
const turnOf = new Quaternion();
const poseOf = new Matrix4();
/** How a gun is turned at a time: round, and up. */
function turnTo(i: number, t: number): [round: number, up: number] {
  const [x, y, z, k] = TUNING.guns.at[i]!;
  clawPose(t, aimAt, turnOf);
  aimAt.applyMatrix4(shipPose(t, poseOf).invert());
  aimAt.x -= x!;
  aimAt.y -= y! + TUNING.guns.hinge * k!;
  aimAt.z -= z!;
  return [Math.atan2(-aimAt.x, -aimAt.z), Math.atan2(aimAt.y, Math.hypot(aimAt.x, aimAt.z))];
}
/** The mouth of one of a gun's two barrels, in the ship's frame. */
function muzzleOf(i: number, barrel: number, t: number): Vector3 {
  const { at, hinge, front, reach, apart } = TUNING.guns;
  const [x, y, z, k] = at[i]!;
  const [round, up] = turnTo(i, t);
  return v((barrel ? 1 : -1) * apart, 0, -reach)
    .applyAxisAngle(v(1, 0, 0), up)
    .add(v(0, hinge, -front))
    .applyAxisAngle(v(0, 1, 0), round)
    .multiplyScalar(k!)
    .add(v(x!, y!, z!));
}

interface Gun {
  head: Group;
  cradle: Group;
  barrels: Mesh[];
}
/** One gun: a flat drum on the hull, a sloped house that turns on it, and two long barrels in a round shield. */
function gun(steel: Material, dark: Material, copper: Material): { whole: Group; gun: Gun } {
  const [whole, head, cradle] = [new Group(), new Group(), new Group()];
  const { hinge, front, reach, apart } = TUNING.guns;
  const turned = (line: readonly (readonly [number, number])[], n = 24) =>
    new LatheGeometry(
      line.map(([r, y]) => new Vector2(r, y)),
      n,
    );
  const put = (to: Group, g: BufferGeometry, m: Material) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.computeVertexNormals();
    const mesh = new Mesh(flat, m);
    mesh.castShadow = mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  };
  const drum = [
    [0.86, -0.4],
    [0.86, 0],
    [0.78, 0.07],
    [0.6, 0.07],
  ] as const;
  put(whole, turned(drum, 16), steel);
  put(whole, new CylinderGeometry(0.62, 0.66, 0.1, 32).translate(0, 0.09, 0), dark);
  // The house, a thick plate on each cheek, and a block with the eyes that find the enemy.
  const house = [
    rib(-0.62, [0.26, 0.24], [0.42, 0.18, 0.13], [0.4, 0.11]),
    rib(-0.42, [0.3, 0.5], [0.56, 0.27, 0.15], [0.52, 0.11]),
    rib(0.4, [0.34, 0.56], [0.6, 0.3, 0.15], [0.56, 0.11]),
    rib(0.72, [0.3, 0.44], [0.5, 0.26, 0.16], [0.48, 0.11]),
    rib(0.92, [0.2, 0.3], [0.34, 0.22, 0.16], [0.32, 0.12]),
  ];
  put(head, hull(house).done(), steel);
  const cheek = [
    rib(-0.72, [0.02, 0.28], [0.05, 0.24, 0.16], [0.03, 0.12]),
    rib(-0.3, [0.03, 0.4], [0.07, 0.32, 0.16], [0.04, 0.1]),
    rib(0.44, [0.03, 0.42], [0.07, 0.34, 0.16], [0.04, 0.1]),
    rib(0.66, [0.02, 0.32], [0.05, 0.28, 0.18], [0.03, 0.13]),
  ];
  for (const side of [-1, 1])
    put(
      head,
      hull(cheek)
        .done()
        .translate(side * 0.63, 0, 0),
      steel,
    );
  put(head, new BoxGeometry(0.26, 0.1, 0.24).translate(0.12, 0.6, 0.26), dark);
  put(head, new BoxGeometry(0.44, 0.05, 0.34).translate(-0.02, 0.57, 0.1), steel);
  cradle.position.set(0, hinge, -front);
  put(cradle, new CylinderGeometry(0.2, 0.2, 0.74, 20).rotateZ(Math.PI / 2), dark);
  const sleeve = [
    [0.12, 0],
    [0.12, -0.5],
    [0.09, -0.56],
  ] as const;
  const line = [
    [0.055, 0.1],
    [0.06, -1.02],
    [0.045, -1.08],
    [0.042, -reach + 0.4],
    [0.07, -reach + 0.36],
    [0.07, -reach],
    [0.038, -reach],
    [0.038, -reach + 0.3],
  ] as const;
  const along = (g: BufferGeometry, side: number) =>
    g.rotateX(Math.PI / 2).translate(side * apart, 0, 0);
  const barrels = [-1, 1].map((side) => {
    put(cradle, along(turned(sleeve, 12), side), steel);
    const barrel = put(cradle, along(turned(line, 20), side), dark);
    // Three copper bands on it, where it is cooled.
    for (const z of [0.72, 0.82, 0.92])
      barrel.add(
        new Mesh(new TorusGeometry(0.06, 0.013, 8, 20).translate(side * apart, 0, -z), copper),
      );
    return barrel;
  });
  head.add(cradle);
  whole.add(head);
  return { whole, gun: { head, cradle, barrels } };
}

export class Fight {
  /** Goes on the ship, and turns with it. */
  readonly group = new Group();
  readonly bolts = new InstancedBufferGeometry();
  /** For lay.glsl: where each hit is, and how many seconds ago. Ours are in the ship's frame, theirs round the claw. */
  readonly uniforms = {
    uShipFrom: { value: new Matrix4() },
    uHits: { value: Array.from({ length: HITS.ours }, () => new Vector4(0, 0, 0, -1)) },
    uTheir: { value: Array.from({ length: HITS.theirs }, () => new Vector4(0, 0, 0, -1)) },
    uClawAt: { value: new Vector4() },
    uWorn: { value: 0 },
    uDrive: { value: 0 },
  };
  /** The light of the latest hit on her plates. */
  readonly lamp = { at: new Vector3(), bright: 0 };
  private readonly guns: Gun[] = [];
  private readonly all = volleys();
  private readonly way = new Quaternion();
  private readonly pose = new Matrix4();

  constructor() {
    // The same paint as the hull they stand on.
    const base = { ...{ color: '#9aa3af', cell: 1.5, fine: 0.8, seam: 0.45, windows: 0 } } as const;
    const worn1 = { ...base, wear: 0.3, neat: 1, rough: 0.33, metal: 0.7 } as const;
    const steel = plating(worn1);
    const dark = plating({ ...worn1, color: '#3c4148', cell: 0.5 });
    const copper = plating({ ...worn1, color: '#b8501f', rough: 0.24, metal: 0.95 });
    for (const [x, y, z, k] of TUNING.guns.at) {
      const { whole, gun: one } = gun(steel, dark, copper);
      whole.position.set(x!, y!, z!);
      whole.scale.setScalar(k!);
      this.group.add(whole);
      this.guns.push(one);
    }
    this.group.matrixAutoUpdate = false;
    const { shots } = this.all;
    const flat = new PlaneGeometry(2, 2);
    const [from, go, life] = [
      new Float32Array(shots.length * 3),
      new Float32Array(shots.length * 3),
      new Float32Array(shots.length * 4),
    ];
    shots.forEach((s, i) => {
      s.at.toArray(from, i * 3);
      s.go.toArray(go, i * 3);
      life.set([s.from, s.life, s.size, s.kind], i * 4);
    });
    this.bolts.index = flat.index;
    this.bolts.setAttribute('position', flat.getAttribute('position'));
    this.bolts.setAttribute('iFrom', new InstancedBufferAttribute(from, 3));
    this.bolts.setAttribute('iGo', new InstancedBufferAttribute(go, 3));
    this.bolts.setAttribute('iLife', new InstancedBufferAttribute(life, 4));
    this.bolts.instanceCount = shots.length;
  }

  update(t: number): void {
    const isOn = t >= FIGHT.from && t <= FIGHT.until;
    // Before and after the fight they only stand there. When she breaks they are gone, which a finished shot must not do.
    this.group.visible = t < WHEN.breakAft;
    const u = this.uniforms;
    this.lamp.bright = 0;
    u.uClawAt.value.w = 0;
    if (!isOn) return;
    const pose = shipPose(t, this.group.matrix);
    this.group.matrixWorldNeedsUpdate = true;
    u.uShipFrom.value.copy(pose).invert();
    const { guns, lasts, worn, lamp, claw } = TUNING;
    this.guns.forEach(({ head, cradle, barrels }, i) => {
      const [round, up] = turnTo(i, t);
      head.rotation.y = round;
      cradle.rotation.x = up;
      const times = this.all.fired[i]!;
      const last = times.findLastIndex((s) => s <= t);
      barrels.forEach((b, k) => {
        const mine = last - ((last - k) & 1);
        b.position.z =
          mine < 0 ? 0 : guns.kick * Math.max(0, 1 - (t - times[mine]!) / guns.back) ** 2;
      });
    });
    u.uWorn.value =
      worn[0]! + (worn[1]! - worn[0]!) * clamp01((t - FIGHT.from) / (FIGHT.until - FIGHT.from));
    u.uDrive.value = smooth(FIGHT.from + 6, FIGHT.until - 4, t);
    clawPose(t, this.lamp.at, this.way);
    u.uClawAt.value.set(...this.lamp.at.toArray(), CLAW.r * claw.shield);
    const list = (to: Vector4[], hits: Hit[], long: number) => {
      const now = hits.filter((h) => h.t <= t && t - h.t < long).slice(-to.length);
      to.forEach((w, i) => {
        const h = now[now.length - 1 - i];
        if (h) w.set(h.at.x, h.at.y, h.at.z, (t - h.t) / long);
        else w.w = -1;
      });
      return now[now.length - 1];
    };
    list(u.uTheir.value, this.all.theirs, lasts.theirs);
    const latest = list(u.uHits.value, this.all.ours, lasts.ours);
    if (!latest) return;
    const { at } = this.lamp;
    at.copy(latest.at)
      .sub(SHIELD.at)
      .multiplyScalar(lamp.out)
      .add(SHIELD.at)
      .applyMatrix4(this.pose.copy(pose));
    this.lamp.bright = lamp.bright * Math.exp(-(t - latest.t) * lamp.fade);
  }
}
