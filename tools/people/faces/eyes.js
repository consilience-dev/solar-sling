import { EMOTIONS, EXPR, expand } from './js/face.js';
import { rng } from './js/hair.js';

/**
 * His eyes. Human Lab points both eyeballs straight at what he looks at, or inwards. In real people the eyeball itself
 * points a few degrees further out than the gaze, so straight ones read as cross-eyed.
 */
const TUNING = {
  /** How far each eyeball turns out (radians). */
  out: 0.075,
  /** At rest the upper lid covers the top of the iris, and the lower one touches its edge. */
  rest: { eyesClosed: 0.1, lidTightener: 0.1 },
  /** One lid always hangs a little lower. His right and his left, against the rest. */
  sides: { _R: 0.6, _L: 1.75 },
  /** Light that passes the iris gathers on the side away from the lamp. */
  glow: 1.5,
  white: [0.56, 0.5, 0.455],
  size: 0.385,
  /** How much the eyeball draws back behind a shut lid. */
  shut: 0.06,
  /** The pink corner by the nose: its colour, and its size against Human Lab's. */
  corner: {
    color: [0.26, 0.085, 0.07],
    pale: [0.4, 0.2, 0.16],
    size: [1.3, 0.62, 0.5],
    bumps: 0.35,
  },
  /** The wet edge of the lower lid mirrored the room like blue glass. */
  edge: { color: [0.34, 0.16, 0.13, 0.4], rough: 0.32, shine: 0.45 },
  /**
   * The whites: veins (how far Human Lab's drawing of them is pulled towards the iris, how strong, their colour), and stains
   * (size, how much), yellower and darker towards the corners.
   */
  veins: { pull: 0.66, strong: 0.6, color: [0.62, 0.2, 0.15] },
  stains: { size: 2.6, much: 0.16, color: [0.93, 0.8, 0.62], corners: 0.5 },
  /** Lashes stand in bunches of up to so many, lean together at the tips, and cross. Lengths are in cm, shortest and longest. */
  lashes: {
    bunch: 5,
    together: 0.2,
    cross: 0.3,
    curl: 0.45,
    upper: [0.36, 0.78],
    lower: [0.2, 0.62],
    width: [0.55, 1.05],
  },
};

/** Human Lab's lashes stand in even rows, like a comb. */
function tousle(hair) {
  const { bunch, together, cross, curl, upper, lower, width } = TUNING.lashes;
  const R = rng(21);
  const all = hair.lash;
  for (let i = 0; i < all.length; ) {
    const n = Math.min(all.length - i, 1 + Math.floor(R() * bunch));
    const long = R();
    const turn = (R() - 0.5) * cross;
    for (let k = 0; k < n; k++, i++) {
      const l = all[i];
      const [a, b] = l.upper ? upper : lower;
      // Longest a little outside the middle.
      const place = Math.sin(Math.PI * Math.min(1, l.out * 0.72 + 0.12));
      l.L = (a + (b - a) * (0.65 * long + 0.35 * R())) * (0.55 + 0.45 * place);
      const side = hair.eyes[l.s].side;
      l.j[0] = turn - side * (k - (n - 1) / 2) * together + (R() - 0.5) * cross * 0.7;
      l.j[1] = (R() - 0.4) * curl;
      l.wide = width[0] + (width[1] - width[0]) * R();
    }
  }
  const put = hair.la.put.bind(hair.la);
  hair.la.put = (i, points, n, w, ...rest) => put(i, points, n, w * all[i].wide, ...rest);
}

/** Call once. Returns set({ out, lids, size }), each of which can be left out. */
export function eyes(human, { THREE, T }) {
  const drawn = new THREE.TextureLoader().load('./data/sclera.jpg');
  drawn.anisotropy = 4;
  const { eu, face } = human;
  tousle(human.faceHair);
  eu.scl.value.set(...TUNING.white);
  let out = TUNING.out;
  for (const e of human.eyes) {
    const pose = e.pose.bind(e);
    const lid = EXPR.indexOf(e.side > 0 ? 'eyesClosed_L' : 'eyesClosed_R');
    e.pose = (head, yaw, pitch, cam) => {
      pose(head, yaw + e.side * out, pitch, cam);
      // The cornea stands out and would come through a shut lid.
      const k = 1 - TUNING.shut * Math.max(0, (face.out[lid] - 0.6) / 0.4);
      e.mesh.matrix.scale({ x: k, y: k, z: k });
    };
    const own = e.mat.colorNode;
    const p = T.positionLocal.toVarying();
    e.mat.colorNode = T.Fn(() => {
      const c = own.toVar();
      const q = p.xy.div(eu.irisR);
      const r = q.length();
      const iris = T.smoothstep(1.02, 0.9, r)
        .mul(T.step(0, p.z))
        .mul(T.smoothstep(0.34, 0.5, r));
      const away = T.dot(q, T.vec2(0.55, -0.83)).mul(0.5).add(0.5);
      const white = T.smoothstep(1, 1.12, r).toVar();
      const { veins, stains } = TUNING;
      const at = T.vec2(T.atan(p.x, p.z).mul(veins.pull).add(0.5), p.y.mul(veins.pull).add(0.5));
      const corner = T.smoothstep(0.35, 1, T.abs(p.x)).mul(white);
      const patch = T.mx_noise_float(p.mul(stains.size)).mul(0.5).add(0.5);
      const stain = patch.mul(stains.much).add(corner.mul(stains.corners)).mul(white);
      c.rgb.mulAssign(T.mix(T.vec3(1), T.vec3(...stains.color), stain));
      const vein = T.texture(drawn, at).r.mul(veins.strong).mul(patch.add(0.4)).min(1).mul(white);
      c.rgb.mulAssign(T.mix(T.vec3(1), T.vec3(...veins.color), vein));
      return T.vec4(c.rgb.mul(iris.mul(away.mul(away)).mul(TUNING.glow).add(1)), 1);
    })();
    e.mat.needsUpdate = true;
  }
  for (const w of human.wet) {
    const { material } = w.car;
    const { color, pale, bumps } = TUNING.corner;
    const spot = T.mx_noise_float(T.positionLocal.mul(3)).toVar();
    material.colorNode = T.vec4(
      T.mix(T.vec3(...color), T.vec3(...pale), spot.add(0.4).clamp(0, 1)),
      1,
    );
    material.positionNode = T.positionLocal.mul(spot.mul(bumps).add(1));
    const edge = w.mesh.material;
    edge.colorNode = T.vec4(...TUNING.edge.color);
    edge.roughness = TUNING.edge.rough;
    edge.specularIntensity = TUNING.edge.shine;
    edge.needsUpdate = true;
    material.needsUpdate = true;
    const update = w.update.bind(w);
    w.update = (headM) => {
      update(headM);
      w.car.matrix.scale({
        x: TUNING.corner.size[0],
        y: TUNING.corner.size[1],
        z: TUNING.corner.size[2],
      });
    };
  }
  const rest = Object.keys(TUNING.rest);
  return (look = {}) => {
    out = look.out ?? TUNING.out;
    eu.irisR.value = look.size ?? TUNING.size;
    for (const k of rest) {
      delete EMOTIONS.neutral.face[k];
      for (const [side, share] of Object.entries(TUNING.sides))
        EMOTIONS.neutral.face[k + side] = (look.lids ?? TUNING.rest[k]) * share;
    }
    face.emoE.neutral.set(expand(EMOTIONS.neutral.face));
  };
}
