import type { FrameInfo } from '@/contracts';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import type { CameraMode } from '@/render/momentum/camera';
import type { momentum } from '@/sim';
import type { FlightView, Gauges } from './view';

type Dir = momentum.Dir;
type State = Readonly<momentum.FlightState>;

const TUNING = {
  /** Vertical field of view, degrees. */
  fov: 75,
  /** The camera sits this far behind and above the ship, cu. */
  behind: 26,
  above: 7,
  /** Seconds the camera takes to follow the ship sideways. */
  lag: 0.12,
  /** Inside this distance from the destination the target camera turns to look straight ahead, cu. */
  straighten: 400,
  /** Nearer than this to the camera nothing is drawn, cu. */
  near: 3,
  /** Rocks farther than this are left out, cu. */
  far: 3200,
  /** Seconds along the straight path that get a tick. */
  ticks: [0.5, 1, 1.5, 2],
  /** A rock that would meet the ship within this many seconds is outlined. */
  threatSeconds: 2,
  threatRoom: 3,
  /** The ring that shows where the ship will push, cu out along the nose. */
  pointer: 14,
  stars: 220,
  /** Radii of a fuel wisp and a boost orb as drawn, cu. */
  wisp: 3,
  orb: 5,
  /** Half sizes of the ship as drawn, cu. */
  ship: { nose: 3.4, tail: 2.2, wing: 2.4, fin: 1.7, saucer: 2.8 },
  pixelRatio: 1.5,
  colour: {
    sky: '#05030d',
    star: '#cfd6ff',
    rock: '#5b5568',
    rockEdge: '#ff5a4a',
    threat: '#ffd0c8',
    wisp: '#58b8ff',
    orb: '#ffd24a',
    gate: '#7dffb0',
    gateDone: '#2f6b4a',
    destination: '#9fe8ff',
    hull: '#e9ecff',
    belly: '#7a7f9c',
    fin: '#ff8bd0',
    plume: '#ffb060',
    drift: '#ffffff',
    pointer: '#ffb060',
    fuel: '#58b8ff',
    boost: '#ffd24a',
    dodge: '#ffffff',
  },
};

const dot = (a: Readonly<Dir>, b: Readonly<Dir>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Readonly<Dir>, b: Readonly<Dir>): Dir => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v: Dir): Dir => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const mixDir = (a: Readonly<Dir>, b: Readonly<Dir>, k: number): Dir =>
  unit([mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]);

interface Seen {
  x: number;
  y: number;
  /** Pixels per cu at that depth. */
  scale: number;
  depth: number;
}

/**
 * A plain drawing of the flight on a 2D canvas: the same cameras and markers as the real view, no shading.
 * It is the stand-in while the real view is built, the fallback where WebGL is missing, and quick to render
 * for checks without a graphics card.
 */
export class SketchView implements FlightView {
  private readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private leg: momentum.FlightLeg | null = null;
  private mode: CameraMode = 'ring';
  private readonly stars: Dir[] = [];
  private eye: Dir = [0, TUNING.above, -TUNING.behind];
  private forward: Dir = [0, 0, 1];
  private right: Dir = [1, 0, 0];
  private up: Dir = [0, 1, 0];
  private side: [number, number] = [0, 0];
  private lastTime = 0;
  private width = 1;
  private height = 1;
  private focal = 1;

  constructor(private readonly host: HTMLElement) {
    const g = this.canvas.getContext('2d');
    if (!g) throw new Error('This browser gives no 2D canvas');
    this.g = g;
    this.canvas.className = 'sketch';
    host.append(this.canvas);
    // A fixed scatter of stars, the same on every visit.
    let seed = 12345;
    const next = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < TUNING.stars; i++) {
      this.stars.push(unit([next() * 2 - 1, next() * 2 - 1, next() * 1.2 + 0.15]));
    }
    this.resize();
  }

  load(leg: momentum.FlightLeg): Promise<void> {
    this.leg = leg;
    this.side = [0, 0];
    this.lastTime = 0;
    return Promise.resolve();
  }

  /** The sketch is plain already. */
  setPicture(): void {}

  /** The sketch rings no rocks. */
  rockAhead(): null {
    return null;
  }

  setCamera(mode: CameraMode): void {
    this.mode = mode;
  }

  /** The plain sketch keeps to the course's axis and has none of these. */
  setShips(): void {}
  jump(): void {}
  setAhead(): void {}
  framesBehind(): number {
    return 0;
  }
  setLock(): void {}
  look(): void {}
  setCameraValues(): void {}
  setRoofRules(): void {}
  setFreeLooks(): void {}
  setPushMark(): void {}
  setEdgeRush(): void {}
  setWorldIsDown(): void {}
  setWheels(): void {}
  setApproach(): void {}
  setAim(): void {}
  setHeld(): void {}
  setGroove(): void {}
  setThrow(): void {}
  flung(): void {}
  setLanding(): void {}
  setGuide(): void {}
  setDriftWarning(): void {}
  buoyStep(): number {
    return 0;
  }

  buoySide(): number {
    return 0;
  }

  buoysPassed(): number {
    return 0;
  }

  cameraRight(): Readonly<Dir> {
    return this.right;
  }

  cameraUp(): Readonly<Dir> {
    return this.up;
  }

  resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, TUNING.pixelRatio);
    this.width = Math.max(1, Math.round(this.host.clientWidth * ratio));
    this.height = Math.max(1, Math.round(this.host.clientHeight * ratio));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.focal = this.height / 2 / Math.tan((TUNING.fov * Math.PI) / 360);
  }

  update(
    prev: State,
    curr: State,
    { alpha: frame }: Readonly<FrameInfo>,
    _events: readonly momentum.FlightEvent[],
    gauges: Readonly<Gauges>,
  ): void {
    const leg = this.leg;
    if (!leg) return;
    const ship: Dir = [
      mix(prev.x, curr.x, frame),
      mix(prev.y, curr.y, frame),
      mix(prev.z, curr.z, frame),
    ];
    const nose = mixDir(prev.nose, curr.nose, frame);
    const up = mixDir(prev.up, curr.up, frame);
    const wing = unit(cross(up, nose));
    const t = mix(prev.t, curr.t, frame);
    const seconds = mix(prev.seconds, curr.seconds, frame);
    this.aimCamera(ship, nose, up, leg, seconds);

    const g = this.g;
    g.fillStyle = TUNING.colour.sky;
    g.fillRect(0, 0, this.width, this.height);
    this.drawStars();

    const d = leg.destination;
    this.ring([d.x, d.y, d.z], d.radius, TUNING.colour.destination, 3);
    leg.gates.forEach((gate, i) => {
      const done = curr.gateTaken[i] === 1;
      this.ring(
        [gate.x, gate.y, gate.z],
        gate.radius,
        done ? TUNING.colour.gateDone : TUNING.colour.gate,
        2,
      );
    });
    leg.wisps.forEach((wisp, i) => {
      if (curr.wispTaken[i] !== 1)
        this.blob([wisp.x, wisp.y, wisp.z], TUNING.wisp, TUNING.colour.wisp);
    });
    leg.orbs.forEach((orb, i) => {
      if (curr.orbTaken[i] !== 1) this.blob([orb.x, orb.y, orb.z], TUNING.orb, TUNING.colour.orb);
    });
    // How fast the course clock runs against the player's, which is how fast the rocks drift on screen.
    const ticked = curr.seconds - prev.seconds;
    const pace = ticked > 0 ? (curr.t - prev.t) / ticked : 1;
    this.drawRocks(leg, curr, ship, t, pace);
    this.drawPath(curr, ship, d.z);
    this.drawShip(ship, nose, up, wing, curr);
    this.drawGauges(ship, gauges, curr.dodgeReady);
  }

  /** The target camera looks at the destination gate with a level horizon; the ship camera rides behind the nose. */
  private aimCamera(ship: Dir, nose: Dir, up: Dir, leg: momentum.FlightLeg, seconds: number): void {
    const dt = this.lastTime > 0 ? Math.max(0, seconds - this.lastTime) : 0;
    this.lastTime = seconds;
    if (this.mode === 'free') {
      this.forward = nose;
      this.up = up;
      this.right = unit(cross(up, nose));
      this.eye = [
        ship[0] - nose[0] * TUNING.behind + up[0] * TUNING.above,
        ship[1] - nose[1] * TUNING.behind + up[1] * TUNING.above,
        ship[2] - nose[2] * TUNING.behind + up[2] * TUNING.above,
      ];
      this.side = [ship[0], ship[1]];
      return;
    }
    const d = leg.destination;
    const left = d.z - ship[2];
    const toGate = unit([d.x - ship[0], d.y - ship[1], Math.max(left, 1)]);
    const k = Math.max(0, Math.min(1, left / TUNING.straighten));
    this.forward = mixDir([0, 0, 1], toGate, k);
    this.right = unit(cross([0, 1, 0], this.forward));
    this.up = cross(this.forward, this.right);
    // The camera follows the ship sideways a moment late, so that a push is seen as the ship sliding in the frame.
    const follow = dt > 0 ? 1 - Math.exp(-dt / TUNING.lag) : 1;
    this.side[0] = mix(this.side[0], ship[0], follow);
    this.side[1] = mix(this.side[1], ship[1], follow);
    this.eye = [
      this.side[0] - this.forward[0] * TUNING.behind,
      this.side[1] - this.forward[1] * TUNING.behind + TUNING.above,
      ship[2] - this.forward[2] * TUNING.behind,
    ];
  }

  private see(p: Readonly<Dir>): Seen | null {
    const rel: Dir = [p[0] - this.eye[0], p[1] - this.eye[1], p[2] - this.eye[2]];
    const depth = dot(rel, this.forward);
    if (depth < TUNING.near) return null;
    const scale = this.focal / depth;
    return {
      x: this.width / 2 + dot(rel, this.right) * scale,
      y: this.height / 2 - dot(rel, this.up) * scale,
      scale,
      depth,
    };
  }

  private drawStars(): void {
    const g = this.g;
    g.fillStyle = TUNING.colour.star;
    for (const s of this.stars) {
      const depth = dot(s, this.forward);
      if (depth < 0.05) continue;
      const x = this.width / 2 + (dot(s, this.right) / depth) * this.focal;
      const y = this.height / 2 - (dot(s, this.up) / depth) * this.focal;
      g.fillRect(x, y, 1.5, 1.5);
    }
  }

  private ring(p: Dir, radius: number, colour: string, width: number): void {
    const s = this.see(p);
    if (!s) return;
    const g = this.g;
    g.strokeStyle = colour;
    g.lineWidth = Math.max(1, width * Math.min(2, s.scale * 3));
    g.beginPath();
    g.arc(s.x, s.y, Math.max(1, radius * s.scale), 0, Math.PI * 2);
    g.stroke();
  }

  private blob(p: Dir, radius: number, colour: string): void {
    const s = this.see(p);
    if (!s) return;
    const g = this.g;
    g.fillStyle = colour;
    g.beginPath();
    g.arc(s.x, s.y, Math.max(1.5, radius * s.scale), 0, Math.PI * 2);
    g.fill();
  }

  private drawRocks(
    leg: momentum.FlightLeg,
    curr: State,
    ship: Dir,
    t: number,
    pace: number,
  ): void {
    const g = this.g;
    const seen: Array<{ s: Seen; radius: number; threat: boolean; hit: boolean }> = [];
    leg.rocks.forEach((rock, i) => {
      const p: Dir = [rock.x + rock.vx * t, rock.y + rock.vy * t, rock.z + rock.vz * t];
      if (p[2] - ship[2] > TUNING.far) return;
      const s = this.see(p);
      if (!s) return;
      // Closest approach of rock and ship over the next seconds, each on its straight path.
      const rel: Dir = [p[0] - ship[0], p[1] - ship[1], p[2] - ship[2]];
      const vel: Dir = [
        rock.vx * pace - curr.vx,
        rock.vy * pace - curr.vy,
        rock.vz * pace - curr.vz,
      ];
      const speed2 = dot(vel, vel) || 1;
      const when = Math.max(0, Math.min(TUNING.threatSeconds, -dot(rel, vel) / speed2));
      const miss = Math.hypot(
        rel[0] + vel[0] * when,
        rel[1] + vel[1] * when,
        rel[2] + vel[2] * when,
      );
      const threat =
        when < TUNING.threatSeconds && miss < rock.radius + SHIP_RADIUS_CU + TUNING.threatRoom;
      seen.push({ s, radius: rock.radius, threat, hit: curr.rockHit[i] === 1 });
    });
    seen.sort((a, b) => b.s.depth - a.s.depth);
    for (const { s, radius, threat, hit } of seen) {
      const r = Math.max(1, radius * s.scale);
      g.fillStyle = TUNING.colour.rock;
      g.globalAlpha = hit ? 0.35 : 1;
      g.beginPath();
      g.arc(s.x, s.y, r, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = threat ? TUNING.colour.threat : TUNING.colour.rockEdge;
      g.lineWidth = threat ? 4 : 1.5;
      g.stroke();
    }
  }

  /** The straight path the ship is on: ticks along it and a dot where it crosses the destination's plane. */
  private drawPath(curr: State, ship: Dir, endZ: number): void {
    const g = this.g;
    const at = (seconds: number): Dir => [
      ship[0] + curr.vx * seconds,
      ship[1] + curr.vy * seconds,
      ship[2] + curr.vz * seconds,
    ];
    g.fillStyle = TUNING.colour.drift;
    g.globalAlpha = 0.6;
    for (const seconds of TUNING.ticks) {
      const s = this.see(at(seconds));
      if (s) g.fillRect(s.x - 2, s.y - 2, 4, 4);
    }
    g.globalAlpha = 1;
    const left = Math.max(0.1, (endZ - ship[2]) / Math.max(1, curr.vz));
    const end = this.see(at(left));
    if (!end) return;
    const margin = 18;
    const x = Math.max(margin, Math.min(this.width - margin, end.x));
    const y = Math.max(margin, Math.min(this.height - margin, end.y));
    g.strokeStyle = TUNING.colour.drift;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.stroke();
    g.fillRect(x - 1.5, y - 1.5, 3, 3);
  }

  private drawShip(ship: Dir, nose: Dir, up: Dir, wing: Dir, curr: State): void {
    const g = this.g;
    const at = (n: number, w: number, u: number): Seen | null =>
      this.see([
        ship[0] + nose[0] * n + wing[0] * w + up[0] * u,
        ship[1] + nose[1] * n + wing[1] * w + up[1] * u,
        ship[2] + nose[2] * n + wing[2] * w + up[2] * u,
      ]);
    const { ship: size } = TUNING;
    const tip = at(size.nose, 0, 0);
    const left = at(-size.tail, -size.wing, 0);
    const rightTip = at(-size.tail, size.wing, 0);
    const tail = at(-size.tail, 0, 0);
    const fin = at(-size.tail, 0, size.fin);
    if (!tip || !left || !rightTip || !tail || !fin) return;
    // The belly shows when the ship is seen from below.
    const fromAbove =
      dot(up, [this.eye[0] - ship[0], this.eye[1] - ship[1], this.eye[2] - ship[2]]) > 0;
    g.fillStyle = fromAbove ? TUNING.colour.hull : TUNING.colour.belly;
    g.globalAlpha = curr.invuln > 0 ? 0.5 : 1;
    g.beginPath();
    g.moveTo(tip.x, tip.y);
    g.lineTo(left.x, left.y);
    g.lineTo(rightTip.x, rightTip.y);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = TUNING.colour.fin;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(tail.x, tail.y);
    g.lineTo(fin.x, fin.y);
    g.stroke();
    if (curr.thrusting) {
      const flame = at(-size.tail - 6, 0, 0);
      if (flame) {
        g.strokeStyle = TUNING.colour.plume;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(tail.x, tail.y);
        g.lineTo(flame.x, flame.y);
        g.stroke();
      }
    }
    if (curr.engine === 'drive') {
      // No nose to show: an arrow along the push while there is one.
      const [px, py, pz] = curr.push;
      const head = this.see([
        ship[0] + px * TUNING.pointer,
        ship[1] + py * TUNING.pointer,
        ship[2] + pz * TUNING.pointer,
      ]);
      const centre = this.see(ship);
      if (head && centre && Math.hypot(px, py, pz) > 0.01) {
        g.strokeStyle = TUNING.colour.pointer;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(centre.x, centre.y);
        g.lineTo(head.x, head.y);
        g.stroke();
        g.beginPath();
        g.arc(head.x, head.y, 5, 0, Math.PI * 2);
        g.stroke();
      }
      return;
    }
    const pointer = at(TUNING.pointer, 0, 0);
    if (pointer) {
      g.strokeStyle = TUNING.colour.pointer;
      g.lineWidth = 1.5;
      g.globalAlpha = 0.8;
      g.beginPath();
      g.moveTo(tip.x, tip.y);
      g.lineTo(pointer.x, pointer.y);
      g.stroke();
      g.beginPath();
      g.arc(pointer.x, pointer.y, 6, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }
  }

  /** Fuel as a blue arc and boost charges as yellow pips, by the ship, with the dodge as a white tick. */
  private drawGauges(ship: Dir, gauges: Readonly<Gauges>, dodgeReady: number): void {
    const s = this.see(ship);
    if (!s) return;
    const g = this.g;
    const radius = Math.max(30, 9 * s.scale);
    const from = Math.PI * 0.65;
    const sweep = Math.PI * 0.7;
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,255,255,0.15)';
    g.beginPath();
    g.arc(s.x, s.y, radius, from, from + sweep);
    g.stroke();
    g.strokeStyle = TUNING.colour.fuel;
    g.beginPath();
    g.arc(s.x, s.y, radius, from, from + sweep * Math.max(0, Math.min(1, gauges.fuel)));
    g.stroke();
    g.fillStyle = TUNING.colour.boost;
    for (let i = 0; i < gauges.boosts; i++) {
      const a = Math.PI * 0.35 - i * 0.22;
      g.beginPath();
      g.arc(s.x + Math.cos(a) * radius, s.y + Math.sin(a) * radius, 4, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = TUNING.colour.dodge;
    g.globalAlpha = dodgeReady >= 1 ? 0.9 : 0.3;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(
      s.x,
      s.y,
      radius + 7,
      -Math.PI * 0.6,
      -Math.PI * 0.6 + Math.PI * 0.2 * Math.min(1, dodgeReady),
    );
    g.stroke();
    g.globalAlpha = 1;
  }
}
