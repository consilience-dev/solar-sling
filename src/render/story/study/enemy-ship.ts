import {
  type BufferGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { sectionOf, soft, turned } from './claw-shell';
import { clutter, loft, type Paint, plating, type Section } from './hull';
import { HULLS, KIND } from './look';

/**
 * The enemy: a claw six kilometres across, black, with a fire held between its arms. One unit is 10 m. It lies in the
 * xy plane, open toward -y, and its front is +z.
 */
export const CLAW = { r: 230, open: 0.52, thick: 44 } as const;

/** Moves a part whose length lies along z to a place on the claw: angle from the top, and distance from the middle. */
const onArc = (g: BufferGeometry, a: number, r: number, twist = 0) => {
  const way = new Vector3(Math.sin(a), Math.cos(a), 0);
  const run = new Vector3(Math.cos(a), -Math.sin(a), 0);
  // The part's top looks outward, its side toward the front.
  const m = new Matrix4().makeBasis(new Vector3().crossVectors(way, run), way, run);
  return g.applyMatrix4(
    new Matrix4()
      .setPosition(way.multiplyScalar(r))
      .multiply(m)
      .multiply(new Matrix4().makeRotationX(twist)),
  );
};

/** What its surfaces look like in the new look: see KIND in look.ts. Black and violet, as it was. */
const BASE = ['#222027', '#2a2831', '#595460', '#1b1a20', '#121116', '#6a5a5c'] as const;
/** How it is fitted out in the new look. */
const FITTED = {
  /** The size of its details against those of the Titan, and by what its windows are measured. */
  ...{ scale: 7, pane: 4.5, windows: 0.3 },
  /** A second plate lies on each shell: where it begins and ends along it, how wide it is, and how far it stands up. */
  over: { from: -0.3, to: 0.4, wide: 0.86, high: 0.05 },
  /** The metal lip at a shell's hind end: how long, and how much larger. */
  lip: { long: 0.05, more: 1.025 },
  /** Where the crown's shells begin, how much smaller the body under them is, and how far each stands up: front, hind end. */
  crown: { cuts: [-208, -150, -112, -30, 28, 62, 128, 218], under: 0.93, ends: [0.96, 1.05] },
  /** Boxes and pipes, against as many as before: most between the shells, none on them. */
  ...{ works: 0.7, blade: 0.12, small: 0.55 },
} as const;

export function enemyShip(): Group {
  const ship = new Group();
  const rng = makeRng(derive(0, 'enemy-ship'));
  const red = new Color(9, 0.9, 0.35);
  const base: Paint = {
    ...{ color: '#54525f', cell: 11, rough: 0.42, metal: 0.55, wear: 0.6 },
    ...{ windows: 0.16, windowColor: red, detail: 1 },
  };
  const own = HULLS ? { skin: { base: BASE, scale: FITTED.scale, bolder: 2.1 } } : {};
  const seen = HULLS ? { pane: FITTED.pane, windows: FITTED.windows } : {};
  const skin = plating({ ...base, ...own, ...seen });
  const inner = plating({
    ...base,
    color: '#2a2830',
    cell: 5,
    windows: 0.5,
    ...own,
    ...(HULLS ? { pane: FITTED.pane } : {}),
  });
  const bits = plating({ ...base, color: '#403e49', cell: 3, windows: 0, ...own });
  const lots = makeRng(derive(1, 'enemy-ship'));
  /** A body through cross-sections: with hard edges, or in the new look smooth and of a kind. */
  const body = (sections: readonly Section[], kind: number = KIND.coat) =>
    HULLS ? soft(sections, kind, lots.float(), lots.range(0.88, 1.08)) : loft(sections);
  const fire = new MeshBasicMaterial({ color: new Color(10, 1.3, 0.35) });
  const add = (g: BufferGeometry, m: Mesh['material'] = skin) => {
    ship.add(new Mesh(g, m));
    return g;
  };
  const { r, open, thick } = CLAW;
  const end = Math.PI - open;
  const n = 23;
  for (const side of [-1, 1])
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const a = side * (t + 0.5 / n) * end;
      const full = (1 - t ** 1.7) * 0.94 + 0.06;
      const long = ((end * r) / n) * 1.32;
      const w = thick * full * (0.8 + 0.12 * Math.cos(i * 2.1));
      const h = thick * full * 1.15;
      // Shells that lie over one another like the plates of a crayfish, each standing up at its hind end.
      const form: Section[] = [
        { z: -0.5 * long, w: w * 0.8, t: h * 0.72, b: h * 0.62, cut: 0.5, slope: 0.42 },
        { z: 0.28 * long, w: w * 1.0, t: h * 1.02, b: h * 0.7, cut: 0.5, slope: 0.42 },
        { z: 0.5 * long, w: w * 0.92, t: h * 1.1, b: h * 0.6, cut: 0.5, slope: 0.3 },
      ];
      const shell = body(form, i % 3 === 0 ? KIND.coat : KIND.ceramic);
      if (side > 0) shell.applyMatrix4(new Matrix4());
      const g = add(onArc(side > 0 ? shell : flip(shell), a, r, 0));
      if (HULLS) {
        const put = (q: BufferGeometry, m = skin) => add(onArc(side > 0 ? q : flip(q), a, r, 0), m);
        const { over, lip, works: many, small } = FITTED;
        const up = over.high * h;
        const raised = [over.from, 0, 0.2, over.to].map((k) => {
          const q = sectionOf(form, k * long);
          return { ...q, w: q.w * over.wide, t: q.t + up, b: -h * 0.3 };
        });
        put(body(raised, i % 3 === 0 ? KIND.ceramic : KIND.coat));
        const edge = (z: number, k: number) => ({
          z: z * long,
          w: w * 0.92 * k,
          t: h * 1.1 * k,
          b: h * 0.6 * k,
          cut: 0.5,
          slope: 0.3,
        });
        put(body([edge(0.5 - lip.long, lip.more), edge(0.502, lip.more)], KIND.titanium));
        const core = onArc(
          loft([z(-0.52 * long, w * 0.7, h * 0.56), z(0.52 * long, w * 0.7, h * 0.56)]),
          a,
          r - h * 0.2,
        );
        if (full > 0.12)
          ship.add(
            clutter(core, bits, rng, Math.round(170 * full * many), (3.2 * full + 0.8) * small),
          );
      } else if (full > 0.12)
        ship.add(clutter(g, bits, rng, Math.round(170 * full), 3.2 * full + 0.8));
      // Its core shows between the shells and along the inner side.
      add(
        onArc(
          loft([z(-0.52 * long, w * 0.55, h * 0.45), z(0.52 * long, w * 0.55, h * 0.45)]),
          a,
          r - h * 0.42,
        ),
        inner,
      );
      if (full > 0.15) {
        // Fire inside it shows through gills, a few to each shell and never the same.
        const gills = 5;
        for (let k = 0; k < gills; k++) {
          if (rng.float() < 0.35) continue;
          const slit = loft(
            [z(-0.3, w * 0.05, 0), z(0.3, w * 0.05, 0)].map((q) => ({
              ...q,
              t: h * rng.range(0.05, 0.16),
              b: h * rng.range(0.05, 0.2),
            })),
          );
          slit.scale(1, 1, 3.2).translate(0, 0, ((k + 0.5) / gills - 0.5) * long * 0.9);
          for (const face of [-1, 1])
            add(onArc(slit.clone().translate(face * w * 0.53, 0, 0), a, r - h * 0.66), fire);
        }
      }
      // Spines on the outside, swept back, and teeth on the inside.
      if (i % 3 === 1 && i < n - 2) {
        const l = (46 + 60 * rng.float()) * (0.35 + full);
        const spine = body(
          [
            { z: 0, w: 5 * full + 1.5, t: 15 * full + 2, b: 15 * full + 2, cut: 0.6, slope: 0.4 },
            {
              z: l * 0.5,
              w: 3.4 * full + 0.8,
              t: 7 * full + 1,
              b: 9 * full + 1,
              cut: 0.6,
              slope: 0.4,
              y: l * 0.05,
            },
            { z: l, w: 0.3, t: 0.4, b: 0.4, y: l * 0.2 },
          ],
          KIND.ceramic,
        ).applyMatrix4(new Matrix4().makeRotationX(-0.95));
        add(onArc(side > 0 ? spine : flip(spine), a, r + h * 0.75));
      }
      if (i % 4 === 2 && i > 4 && i < n - 3) {
        const l = 58 * (0.4 + full);
        const tooth = body(
          [
            { z: 0, w: 4 * full + 1, t: 9 * full + 1, b: 9 * full + 1, cut: 0.6, slope: 0.5 },
            { z: l, w: 0.3, t: 0.4, b: 0.4 },
          ],
          KIND.titanium,
        ).applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2 - 0.35));
        add(onArc(side > 0 ? tooth : flip(tooth), a, r - h * 0.5), inner);
      }
    }
  // The body at the crown of the claw: a long blade that points at you, with a crest.
  const crown: Section[] = [
    { z: -210, w: 8, t: 10, b: 8, cut: 0.6, slope: 0.3 },
    { z: -120, w: 40, t: 46, b: 34, cut: 0.6, slope: 0.34 },
    { z: 20, w: 56, t: 62, b: 44, cut: 0.6, slope: 0.34 },
    { z: 90, w: 44, t: 44, b: 38, cut: 0.6, slope: 0.34 },
    { z: 220, w: 5, t: 5, b: 9, cut: 0.6, slope: 0.4, y: -26 },
  ];
  if (HULLS) {
    // It is armoured as the arms are: shells of different length over a body of works.
    const { cuts, under, ends } = FITTED.crown;
    const slim = (q: Section, k: number): Section => ({ ...q, w: q.w * k, t: q.t * k, b: q.b * k });
    const inside = body(
      crown.map((q) => slim(q, under)),
      KIND.works,
    ).translate(0, r + 6, 0);
    add(inside, inner);
    ship.add(clutter(inside, bits, rng, 1500 * FITTED.blade, 5 * FITTED.small));
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [from, to] = [cuts[k]!, cuts[k + 1]!];
      const at = (z: number, more: number) => slim(sectionOf(crown, z), more);
      const steps = [0, 0.33, 0.66, 1].map((t) =>
        at(from + (to - from) * t - (t === 1 ? 1.5 : 0), ends[0] + (ends[1] - ends[0]) * (1 - t)),
      );
      add(body(steps, k % 3 === 1 ? KIND.coat : KIND.ceramic).translate(0, r + 6, 0));
      const lip = [from - 0.6, from + 3].map((z) => slim(at(Math.max(z, -210), ends[1]), 1.012));
      add(
        body(
          lip.map((q, i) => ({ ...q, z: from - 0.6 + i * 3.6 })),
          KIND.titanium,
        ).translate(0, r + 6, 0),
      );
    }
  } else {
    const blade = add(loft(crown).translate(0, r + 6, 0));
    ship.add(clutter(blade, bits, rng, 1500, 5));
  }
  for (const [x, tall, back] of [
    [0, 150, -60],
    [-26, 96, -80],
    [26, 96, -80],
  ] as const) {
    const crest = body(
      [
        { z: 0, w: 3.5, t: 34, b: 34, cut: 0.6, slope: 0.4 },
        { z: tall, w: 0.5, t: 3, b: 3, y: back * 0.6 },
      ],
      KIND.coat,
    ).applyMatrix4(new Matrix4().makeRotationX(-Math.PI / 2));
    add(crest.translate(x, r + 45, back * 0.4));
  }
  // What it holds: a stem down from the crown, and the fire at its end.
  add(
    body(
      [
        { z: 0, w: 20, t: 20, b: 20, cut: 0.6, slope: 0.5 },
        { z: 120, w: 9, t: 9, b: 9, cut: 0.6, slope: 0.5 },
        { z: 190, w: 15, t: 15, b: 15, cut: 0.6, slope: 0.5 },
      ],
      KIND.coat,
    )
      .applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2))
      .translate(0, r - 20, 0),
    HULLS ? skin : inner,
  );
  const heart = new Mesh(
    new SphereGeometry(16, 40, 24),
    new MeshBasicMaterial({ color: new Color(16, 3.2, 1.0) }),
  );
  heart.userData.isLight = true;
  ship.add(heart);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.6;
    const place = (g: BufferGeometry) =>
      g
        .applyMatrix4(new Matrix4().makeRotationZ(a))
        .applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2))
        .translate(0, 28, 0);
    add(
      place(
        body(
          PRONG.map((q) => ({ ...q, cut: 0.6, slope: 0.5 })),
          KIND.titanium,
        ),
      ),
      inner,
    );
    for (const g of works(makeRng(derive(i, 'enemy-prong')))) add(place(g), bits);
  }
  return ship;
}
/** One of the prongs round the fire: out to its elbow, then in again. `y` is how far from the middle it is. */
const PRONG = [
  { z: 0, w: 3, t: 4, b: 4, y: 13 },
  { z: 26, w: 3, t: 3, b: 5, y: 27 },
  { z: 50, w: 0.4, t: 0.5, b: 0.5, y: 14 },
] as const;
const prongAt = (at: number) => {
  const [p, q] = at < PRONG[1].z ? [PRONG[0], PRONG[1]] : [PRONG[1], PRONG[2]];
  const u = (at - p.z) / (q.z - p.z);
  const mix = (a: number, b: number) => a + (b - a) * u;
  return { w: mix(p.w, q.w), under: mix(p.y - p.b, q.y - q.b) };
};
/** A bar from one point to another. */
function bar(a: Vector3, b: Vector3, w: number, h = w): BufferGeometry {
  const way = b.clone().sub(a);
  const side = new Vector3(0, 1, 0).cross(way);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const up = way.clone().cross(side).normalize();
  return loft([z(0, w, h), z(way.length(), w, h)]).applyMatrix4(
    new Matrix4().makeBasis(side, up, way.clone().normalize()).setPosition(a),
  );
}
/** The works on a prong's inner side, turned to the fire: ribs, cables that sag between them, rams and a joint. */
function works(rng: ReturnType<typeof makeRng>): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const p = (x: number, at: number, off: number) => new Vector3(x, prongAt(at).under - off, at);
  const ribs: number[] = [];
  for (let at = 1.5; at < 45; at += rng.range(0.9, 2)) ribs.push(at);
  for (const at of ribs) {
    const { w } = prongAt(at);
    const [wide, high] = [w * rng.range(0.7, 1.15), rng.range(0.25, 0.75) * (0.4 + w / 5)];
    out.push(bar(p(-wide, at, high * 0.6), p(wide, at, high * 0.6), rng.range(0.14, 0.4), high));
    // Boxes and stumps between them, never the same twice.
    if (rng.float() < 0.75) {
      const [x, tall] = [rng.range(-0.6, 0.6) * w, rng.range(0.3, 1.1) * (0.3 + w / 5)];
      out.push(bar(p(x, at + 0.5, -0.1), p(x, at + 0.5, tall), rng.range(0.14, 0.5)));
    }
  }
  // Cables run along it from rib to rib.
  for (let k = 0; k < 6; k++) {
    const x = rng.range(-0.8, 0.8);
    const thick = rng.range(0.07, 0.17);
    const last = Math.floor(ribs.length * rng.range(0.6, 1)) - 1;
    for (let i = 0; i < last; i++) {
      const [a, b] = [ribs[i]!, ribs[i + 1]!];
      const mid = (a + b) / 2;
      const at = (q: number, sag: number) => p(x * prongAt(q).w, q, 0.55 + sag);
      const low = at(mid, rng.range(0.1, 0.45));
      out.push(bar(at(a, 0), low, thick), bar(low, at(b, 0), thick));
    }
  }
  // The elbow: a drum across it, and two rams that push it open.
  const elbow = PRONG[1].z;
  out.push(bar(p(-3.9, elbow, -1.2), p(3.9, elbow, -1.2), 1.7));
  for (const x of [-2.1, 2.1]) {
    out.push(bar(p(x, elbow - 13, 0.2), p(x, elbow - 5, 1.7), 0.75));
    out.push(bar(p(x, elbow - 5, 1.7), p(x, elbow + 1, 0.3), 0.38));
    out.push(bar(p(x, elbow + 12, 0.1), p(x, elbow + 4, 1.4), 0.55));
    out.push(bar(p(x, elbow + 4, 1.4), p(x, elbow, 0.4), 0.28));
  }
  return out;
}
const z = (at: number, w: number, h: number) => ({ z: at, w, t: h, b: h, cut: 0.5, slope: 0.6 });
/** The same part, seen in a mirror across its length, with its faces still looking out. */
function flip(g: BufferGeometry): BufferGeometry {
  g.scale(1, 1, -1);
  if (g.getAttribute('aPlate')) return turned(g);
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i += 3) {
    const [a, b] = [
      new Vector3().fromBufferAttribute(at, i + 1),
      new Vector3().fromBufferAttribute(at, i + 2),
    ];
    at.setXYZ(i + 1, b.x, b.y, b.z);
    at.setXYZ(i + 2, a.x, a.y, a.z);
  }
  g.computeVertexNormals();
  return g;
}
