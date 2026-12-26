/**
 * Human Lab's mouth, made to be looked at while it is open. As it comes, the light behind his head shines through the
 * skull onto the inside of the mouth, the teeth go dark unless the mouth is wide open, the tongue lies still, and the
 * lips are bright and flat. Nothing in Human Lab's own files changes.
 */
const TUNING = {
  teeth: [0.62, 0.55, 0.45],
  gums: [0.42, 0.13, 0.12],
  tongue: [0.5, 0.18, 0.16],
  lining: [0.2, 0.05, 0.045],
  /** Light at the front of the mouth when it is nearly shut and when it is open, and how fast it fades inwards (1/cm). */
  light: [0.4, 1],
  open: 0.7,
  fade: 0.5,
  /** The lips against the skin round them. */
  lips: [0.62, 0.56, 0.58],
  /** The tongue at its furthest: tip up, tip forward, back up (cm). */
  reach: { up: 1.7, out: 1.6, back: 0.7 },
  /** Upper teeth lower and lower teeth higher than Human Lab sets them (cm), so that they show in speech. */
  upper: -0.12,
  lower: 0.1,
};

/** Call once after the person is made. Returns the tongue's place, { up, out, back } from 0 to 1, to be set every frame. */
export function mouth(human, { stage, T }) {
  const { mouth: m, u } = human;
  const c3 = (c) => T.vec3(...c);
  // Only the light in front reaches in. The lips shade it, as its shadow says.
  const front = T.lights([stage.key]);
  const depth = T.exp(T.positionLocal.z.toVarying().sub(13.1).mul(TUNING.fade)).min(1);
  const [shut, wide] = TUNING.light;
  const lit = depth.mul(T.mix(shut, wide, T.smoothstep(0, TUNING.open, m.open)));
  const relight = (o, colour, rough, coat) => {
    const q = o.material;
    q.lightsNode = front;
    q.colorNode = T.vec4(colour.mul(lit), 1);
    q.aoNode = lit.mul(0.8);
    q.roughness = rough;
    q.clearcoatNode = lit.mul(coat);
    q.needsUpdate = true;
  };
  relight(m.up[0], c3(TUNING.teeth).mul(T.attribute('color', 'vec3')), 0.3, 0.5);
  relight(m.up[1], c3(TUNING.gums), 0.4, 0.6);
  relight(
    m.tg,
    c3(TUNING.tongue).mul(T.mx_noise_float(T.positionLocal.mul(9)).mul(0.16).add(1)),
    0.45,
    0.5,
  );
  relight(m.lining, c3(TUNING.lining), 0.6, 0.2);
  const fit = m.fit.bind(m);
  m.fit = () => {
    fit();
    m.uo[1] += TUNING.upper;
    m.lw[1] += TUNING.lower;
  };
  m.fit();

  const skin = human.headPart.mesh.material;
  const own = skin.colorNode;
  const lip = T.attribute('fld', 'vec4').z.toVarying();
  skin.colorNode = T.Fn(() => {
    const c = own.toVar();
    c.assign(T.vec4(c.rgb.mul(T.mix(T.vec3(1), c3(TUNING.lips), T.smoothstep(0.1, 0.7, lip))), 1));
    return c;
  })();
  skin.needsUpdate = true;
  u.wet.value = 1;

  const tongue = { up: 0, out: 0, back: 0 };
  const g = m.tg.geometry;
  const at = g.attributes.position;
  const rest = at.array.slice();
  const update = m.update.bind(m);
  let was = '';
  m.update = (E, headM) => {
    const now = [tongue.up, tongue.out, tongue.back].map((v) => v.toFixed(3)).join();
    if (now !== was) {
      was = now;
      const { up, out, back } = TUNING.reach;
      for (let i = 0; i < at.count; i++) {
        const t = (rest[i * 3 + 2] - 6.4) / 5.75;
        const tip = Math.max(0, (t - 0.35) / 0.65) ** 1.6;
        const hump = Math.sin(Math.PI * Math.min(1, t * 1.3));
        at.array[i * 3 + 1] = rest[i * 3 + 1] + tongue.up * up * tip + tongue.back * back * hump;
        at.array[i * 3 + 2] = rest[i * 3 + 2] + tongue.out * out * t;
      }
      at.needsUpdate = true;
      g.computeVertexNormals();
    }
    update(E, headM);
  };
  return tongue;
}
