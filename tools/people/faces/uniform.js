/**
 * The ship's uniform for Human Lab's people: a navy tunic with sage shoulders and an orange-edged standing collar.
 * It is painted on the sweater's cloth, which moves and folds as Human Lab made it, in the cloth's own rest space (cm).
 * uniform(lab) adds it to the wardrobe before anyone wears it; collar(human) puts the collar round the neck afterwards.
 */
const TUNING = {
  navy: '#192034',
  sage: '#5a5d50',
  grey: '#2c2b31',
  pipe: '#54535a',
  orange: '#f07a12',
  /** `flare`: how far the foot stands out at the front and at the sides (cm). `drop`: how much lower the foot is in front.
   *  `dip`: how much less high it is there, and how suddenly. `smooth`: how often the neck's outline is evened out.
   *  `edge`, `sole`: lines to cut it to in place of all that, and `belly`: how far it is bowed out between them.
   *  `shine`: how much light glances off the cloth.
   *  `follow`: 0 when only the neck's foot moves it, 1 when its top goes with the neck beside it.
   */
  collar: {
    ...{ foot: 146.7, high: 6.5, gap: [0.05, 0.42], off: [1.15, 1.25], thick: 0.28, cord: 0.3 },
    ...{ flare: [1.3, 1.3], drop: 2.1, dip: [1.6, 1], smooth: 0, follow: 0, belly: 0, shine: 1 },
  },
};

function badge(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  // The three facets of person.ts's badge.
  const [top, left, mid, right] = [
    [128, 14],
    [40, 236],
    [138, 158],
    [232, 214],
  ];
  for (const [points, color] of [
    [[top, left, mid], '#e2e0da'],
    [[top, mid, right], '#8f8d8c'],
    [[left, [140, 192], right, mid], '#b3b0ac'],
  ]) {
    g.fillStyle = color;
    g.beginPath();
    for (const p of points) g.lineTo(...p);
    g.fill();
  }
  g.strokeStyle = TUNING.orange;
  g.lineWidth = 11;
  g.lineCap = 'round';
  g.beginPath();
  for (const [x, y] of [top, left, right]) {
    g.moveTo(...mid);
    g.lineTo(mid[0] + (x - mid[0]) * 0.82, mid[1] + (y - mid[1]) * 0.82);
  }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

/**
 * `shades` changes some of the colours, by their names above. With `patch` the sage lies only on the shoulders, with round corners and
 * two rows of stitches: { inner, low, slope (cm), round, stitch, sleeve (a colour), seam (cm along the arm) }.
 */
export function uniform({ THREE, T, skinNode, TOP, BOTTOM }, shades = {}) {
  const {
    abs,
    attribute,
    cross,
    dot,
    float,
    max,
    min,
    mix,
    normalView,
    normalize,
    sin,
    smoothstep,
    texture,
    vec2,
    vec3,
    vec4,
  } = T;
  const C = { ...TUNING, ...shades };
  const sign = badge(THREE);
  const col = (c) => vec3(...new THREE.Color(c).toArray());
  const line = (d, w) => T.exp(d.div(w).pow(2).negate());

  const make = (paint) => (_stage, bones, _d, X, u) => {
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide });
    const own = attribute('rp', 'vec3');
    const da = attribute('da', 'vec4');
    // The hem swings a little, as Human Lab's shirts do.
    m.positionNode = skinNode(
      bones,
      paint === tunic ? u.sway.mul(0.5).mul(smoothstep(4.5, 0, da.z.mul(8))) : null,
    );
    const p = own.toVarying();
    const n = attribute('rn', 'vec3').toVarying();
    const a = da.toVarying();
    const seam = attribute('sz', 'float').mul(8).toVarying();
    const px = p.fwidth().length().mul(0.7).max(0.01);
    const inside = (d) => smoothstep(px, px.negate(), d);
    const w = abs(n).pow(4);
    const twill = (q) => texture(X.denim, q.div(1.3)).b;
    const weave = twill(p.zy)
      .mul(w.x)
      .add(twill(p.xz).mul(w.y))
      .add(twill(p.xy).mul(w.z))
      .div(w.x.add(w.y).add(w.z));
    const { color, bump, shine } = paint({ p, n, a, seam, px, inside });
    const worn = texture(X.noise, p.xy.mul(0.04).add(p.z.mul(0.03))).r.sub(0.5);
    const lit = T.faceDirection.mul(0.24).add(0.76).mul(a.w.mul(0.45).add(0.55));
    m.colorNode = vec4(color.mul(weave.mul(0.35).add(0.8)).mul(worn.mul(0.2).add(1)).mul(lit), 1);
    const h = weave.mul(0.014).add(bump);
    const P = T.positionView;
    const [dx, dy] = [P.dFdx(), P.dFdy()];
    const r1 = cross(dy, normalView);
    const r2 = cross(normalView, dx);
    const det = dot(dx, r1);
    const slope = r1.mul(h.dFdx()).add(r2.mul(h.dFdy())).mul(T.sign(det));
    m.normalNode = normalize(abs(det).mul(normalView).sub(slope)).mul(T.faceDirection);
    m.roughnessNode = mix(float(0.78), float(0.4), shine);
    m.aoNode = a.w.mul(0.8).add(0.2);
    Object.assign(m, { specularIntensity: 0.45, sheen: 0.25, sheenRoughness: 0.55 });
    return m;
  };

  function tunic({ p, n, a, seam, px, inside }) {
    const ax = abs(p.x);
    const [y, z] = [p.y, p.z];
    const front = smoothstep(-0.1, 0.25, n.z);
    // Along the arm from the shoulder, as Human Lab's wear.js has it: the elbow is near 26, the wrist near 51.
    const s1 = ax
      .sub(17.59)
      .mul(0.6702)
      .add(y.sub(141.94).mul(-0.741))
      .add(z.add(3.22).mul(0.0534));
    const s2 = ax
      .sub(34.79)
      .mul(0.7081)
      .add(y.sub(122.92).mul(-0.4285))
      .add(z.add(1.85).mul(0.5613))
      .add(25.66);
    const s = mix(s1, s2, smoothstep(23, 28, s1));
    const cuff = a.y.mul(8);
    const neck = a.x.mul(8);
    const hem = a.z.mul(8);
    // The hips are as wide as the shoulders, but far below the arm's line.
    const above = ax.sub(17.59).mul(0.741).add(y.sub(141.94).mul(0.6702));
    const arm = max(
      smoothstep(23, 24, ax),
      smoothstep(17, 18.5, ax).mul(smoothstep(-11, -10, above)),
    );
    // How far round the sleeve: 1 on its outside.
    const nx = n.x.mul(T.sign(p.x));
    const outer = nx.mul(0.74).add(n.y.mul(0.67));

    const yoke = float(133.5).sub(ax.sub(7).max(0).mul(0.3)).sub(y);
    const yokeIn = max(yoke, float(6.4).sub(ax));
    const strip = s.mul(0.032).add(-0.1).sub(outer).mul(5);
    const K = C.patch;
    const cut = () => {
      const down = float(K.low).sub(ax.sub(K.inner).max(0).mul(K.slope)).sub(y);
      const q = vec2(float(K.inner).sub(ax), down).add(K.round);
      return q.max(0).length().add(q.x.max(q.y).min(0)).sub(K.round);
    };
    const sageD = (K ? mix(cut(), float(-9), arm) : mix(yokeIn, strip, arm)).toVar();
    const sage = inside(sageD);
    const side = max(
      float(11)
        .add(smoothstep(104, 122, y).mul(2.6))
        .sub(ax),
      y.sub(124),
    ).toVar();
    const ribbed = inside(side).mul(arm.oneMinus());
    const rib = sin(y.add(ax.mul(0.35)).mul(4.1))
      .mul(0.5)
      .add(0.5);
    // The closing: from the left of the collar over the chest, down to the right hip.
    const path = mix(float(-4.6), float(7.2), smoothstep(114, 139, y)).sub(
      smoothstep(114, 88, y).mul(1.5),
    );
    const close = abs(p.x.sub(path)).mul(0.8);
    const flap = close.sub(0.34);
    const tab = (at, r, turn) => {
      const q = p.xy.sub(vec2(...at));
      const [c, k] = [Math.cos(turn), Math.sin(turn)];
      return max(
        abs(q.x.mul(c).add(q.y.mul(k))).sub(r[0]),
        abs(q.y.mul(c).sub(q.x.mul(k))).sub(r[1]),
      );
    };
    const band = abs(hem.sub(4.6)).sub(1.5);
    const tabs = min(
      tab([6.8, 135.4], [0.6, 1.4], 0.6),
      max(band.sub(0.1), abs(ax.sub(8.6)).sub(0.5)),
    );
    const cuffD = cuff.sub(5.2);
    const cuffLine = abs(cuff.sub(5.6)).sub(0.22);

    let c = col(C.navy);
    c = mix(c, col(C.grey).mul(rib.mul(0.5).add(0.62)), ribbed);
    c = mix(c, col(C.grey), inside(float(27).sub(s)).mul(arm));
    c = mix(c, col(C.sage), sage);
    let rows = float(0);
    if (K) {
      const along = s.sub(K.seam);
      c = mix(c, col(K.sleeve), inside(along.negate()).mul(sage));
      const [edge, sleeve] = [sageD.negate(), abs(along)];
      const thread = sin(p.x.add(p.y).add(p.z).mul(26)).mul(0.5).add(0.5).mul(0.6).add(0.4);
      for (const at of K.stitch)
        rows = rows.add(
          line(edge.sub(at), 0.035)
            .add(line(sleeve.sub(at), 0.035))
            .mul(thread),
        );
      rows = rows
        .mul(sage)
        .mul(smoothstep(0.2, 0.06, px))
        .min(1);
      const joint = line(sageD, 0.07).add(line(along, 0.07).mul(sage));
      c = c.mul(joint.min(1).mul(0.6).oneMinus()).mul(rows.mul(0.4).oneMinus());
    } else c = mix(c, col(C.pipe), inside(abs(sageD).sub(0.16)).mul(0.9));
    c = mix(c, col(C.navy).mul(0.45), line(side, 0.12).mul(arm.oneMinus()));
    if (!K) c = mix(c, col(C.pipe), inside(flap).mul(front));
    c = mix(c, col(C.grey).mul(0.5), inside(band));
    c = mix(c, col(C.navy).mul(0.8), inside(cuffD).mul(arm));
    c = mix(c, col(C.orange), inside(cuffLine).mul(arm));
    c = mix(c, col(C.navy).mul(0.9), inside(neck.sub(2.2)));
    if (!K) c = mix(c, col(C.orange), inside(tabs).mul(front));
    const e = p.xy.sub(vec2(10.2, 127.2)).div(7).add(0.5);
    const b = texture(sign, e).level(0);
    const on = b.a
      .mul(T.step(0, e.x))
      .mul(T.step(e.x, 1))
      .mul(T.step(0, e.y))
      .mul(T.step(e.y, 1))
      .mul(front);
    c = mix(c, b.rgb.mul(0.8), on);
    c = c.mul(line(seam, 0.09).mul(0.3).oneMinus());

    const raised = (d, w) => smoothstep(w, -w, d);
    const bump = rib
      .mul(ribbed)
      .mul(0.1)
      .add(raised(sageD, 0.12).mul(0.06))
      .sub(rows.mul(0.04))
      .add(
        raised(flap, 0.12)
          .mul(front)
          .mul(K ? 0 : 0.09),
      )
      .add(raised(band, 0.12).mul(0.08))
      .add(raised(cuffD, 0.12).mul(arm).mul(0.07))
      .add(on.mul(0.09))
      .sub(line(side, 0.1).mul(arm.oneMinus()).mul(0.06));
    return {
      color: c,
      bump: bump.mul(smoothstep(0.35, 0.08, px)),
      shine: on.mul(0.8).add(
        inside(tabs)
          .mul(front)
          .mul(K ? 0 : 0.5),
      ),
    };
  }

  function trousers({ p, n, seam, px, inside }) {
    const ax = abs(p.x);
    const nx = n.x.mul(T.sign(p.x));
    const front = smoothstep(0.1, 0.4, n.z);
    const low = p.y.sub(29).add(nx.mul(3));
    const stripe = max(abs(seam).sub(0.55), smoothstep(0.55, 0.3, nx).mul(4));
    const knee = vec2(ax.sub(13).div(6.2), p.y.sub(48).div(8.5)).length().sub(1).mul(6);
    const pad = inside(knee).mul(front);
    const rib = sin(p.y.mul(3.6)).mul(0.5).add(0.5);
    let c = col(C.navy);
    c = mix(c, col(C.grey).mul(rib.mul(0.5).add(0.62)), pad);
    c = mix(c, col(C.navy).mul(0.4), line(knee, 0.14).mul(front));
    c = mix(c, col(C.grey), inside(low));
    c = mix(c, col(C.pipe), inside(abs(low).sub(0.25)));
    c = mix(c, col(C.sage).mul(0.8), inside(stripe).mul(smoothstep(29, 31, p.y)));
    const bump = rib
      .mul(pad)
      .mul(0.1)
      .add(smoothstep(0.12, -0.12, low).mul(0.07))
      .add(smoothstep(0.1, -0.1, stripe).mul(0.04));
    return { color: c, bump: bump.mul(smoothstep(0.35, 0.08, px)), shine: float(0) };
  }

  TOP.uniform = { ...TOP.sweater, label: 'Uniform', mat: make(tunic) };
  BOTTOM.uniform = { ...BOTTOM.chinos, label: 'Uniform', mat: make(trousers) };
}

/** The standing collar. Returns its meshes, to take away before another neck gets one. It is cut to this neck and held by the bones at the neck's foot, so the head turns inside it. */
export function collar(human, { THREE, skinNode }, shades = {}) {
  const K = { ...TUNING.collar, ...shades.collar };
  const { base } = human.head;
  const { si, sw } = human.headPart.mesh.geometry.attributes;
  const neck = [];
  for (let i = 0; i < human.head.n; i++) {
    const [x, y, z] = [base[i * 3], base[i * 3 + 1], base[i * 3 + 2]];
    // The jaw hangs in front of the neck at the same height. It is further out than a neck can be.
    if (y > 145 && y < 153 && Math.hypot(x, z - 1.2) < 7.6) neck.push([x, y, z, i]);
  }
  const mid = neck.reduce((q, [, , z]) => q + z, 0) / neck.length;
  const [N, R] = [120, 10];
  const turn = (v) => Math.atan2(v[0], v[2] - mid);
  // The neck's outline just above the shoulders, as a smooth ring.
  const ring = Array.from({ length: 72 }, (_, k) => {
    const t = (k / 72) * Math.PI * 2;
    let [sum, all] = [0, 0];
    for (const v of neck) {
      if (Math.abs(v[1] - 151.2) > 1.8) continue;
      const e = Math.exp(-((Math.atan2(Math.sin(turn(v) - t), Math.cos(turn(v) - t)) / 0.22) ** 2));
      sum += e * Math.hypot(v[0], v[2] - mid);
      all += e;
    }
    return all ? sum / all : 6;
  });
  for (let n = 0; n < K.smooth; n++) {
    const old = ring.slice();
    for (let i = 0; i < 72; i++)
      ring[i] = (old[(i + 71) % 72] + 2 * old[i] + old[(i + 1) % 72]) / 4;
  }
  const radius = (t) => {
    const k = ((((t / (Math.PI * 2)) % 1) + 1) % 1) * 72;
    const i = Math.floor(k);
    return ring[i % 72] + (ring[(i + 1) % 72] - ring[i % 72]) * (k - i);
  };
  // Or cut to a given line: the points of its edge and of its foot on one side, from the front to the back.
  const line = (list) => new THREE.CatmullRomCurve3(list.map((v) => new THREE.Vector3(...v)));
  const cut = K.edge && [line(K.sole), line(K.edge)];
  const at = (t, h, out = 0) => {
    if (cut) {
      const s = Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) / Math.PI;
      const [a, b] = cut.map((c) => c.getPoint(s));
      const p = a.lerp(b, h);
      const away = new THREE.Vector3(p.x, 0, p.z - mid).normalize();
      p.addScaledVector(away, out + K.belly * 4 * h * (1 - h));
      if (Math.sin(t) < 0) p.x *= -1;
      return p;
    }
    const front = Math.cos(t);
    const dip = K.dip[0] * Math.sign(front) * Math.abs(front) ** K.dip[1];
    const flare = K.flare[1] + (K.flare[0] - K.flare[1]) * Math.max(0, front);
    const r = radius(t) + K.off[0] + (K.off[1] - K.off[0]) * h + flare * (1 - h) ** 3 + out;
    return new THREE.Vector3(
      r * Math.sin(t),
      K.foot - K.drop * front - 0.6 + h * (K.high - dip),
      mid + r * front - 0.5 * h,
    );
  };
  const gap = (h) => (cut ? 0.002 : K.gap[0] + (K.gap[1] - K.gap[0]) * h ** 1.5);
  const hold = (points) => {
    const foot = neck.filter((v) => v[1] < 150 + 4 * K.follow);
    const [I, W] = [
      new Uint16Array((points.length / 3) * 4),
      new Float32Array((points.length / 3) * 4),
    ];
    for (let p = 0; p < points.length / 3; p++) {
      const sums = new Map();
      for (const v of foot) {
        const e = Math.exp(
          -((v[0] - points[p * 3]) ** 2 + (v[2] - points[p * 3 + 2]) ** 2) / 8 -
            (K.follow * (v[1] - points[p * 3 + 1]) ** 2) / 6,
        );
        for (let c = 0; c < 4; c++)
          sums.set(
            si.getComponent(v[3], c),
            (sums.get(si.getComponent(v[3], c)) ?? 0) + e * sw.getComponent(v[3], c),
          );
      }
      const best = [...sums].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const all = best.reduce((q, [, w]) => q + w, 0) || 1;
      best.forEach(([j, w], c) => {
        I[p * 4 + c] = j;
        W[p * 4 + c] = w / all;
      });
    }
    return [new THREE.BufferAttribute(I, 4), new THREE.BufferAttribute(W, 4)];
  };
  const mesh = (g, color, roughness, specularIntensity = 1) => {
    const [i, w] = hold(g.attributes.position.array);
    g.setAttribute('si', i);
    g.setAttribute('sw', w);
    g.deleteAttribute('uv');
    const m = new THREE.MeshPhysicalNodeMaterial({
      ...{ color, roughness, specularIntensity },
      side: THREE.DoubleSide,
    });
    m.positionNode = skinNode(human.bones);
    const o = new THREE.Mesh(g, m);
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    human.group.add(o);
    return o;
  };
  const points = [];
  const index = [];
  for (const [side, out] of [K.thick / 2, -K.thick / 2].entries())
    for (let j = 0; j <= R; j++)
      for (let i = 0; i <= N; i++) {
        const g = gap(j / R);
        points.push(...at(g + (i / N) * (Math.PI * 2 - 2 * g), j / R, out).toArray());
        if (i === N || j === R) continue;
        const a = (side * (R + 1) + j) * (N + 1) + i;
        const quad = [a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1];
        index.push(...(side ? quad.reverse() : quad));
      }
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  cloth.setIndex(index);
  cloth.computeVertexNormals();
  const edge = [];
  for (let j = 0; j <= 8; j++) edge.push(at(gap(j / 8), j / 8));
  for (let i = 1; i < 40; i++) edge.push(at(gap(1) + (i / 40) * (Math.PI * 2 - 2 * gap(1)), 1));
  for (let j = 8; j >= 0; j--) edge.push(at(-gap(j / 8), j / 8));
  const cord = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 260, K.cord, 10);
  return [
    mesh(cloth, shades.navy ?? TUNING.navy, 0.7, K.shine),
    mesh(cord, shades.orange ?? TUNING.orange, 0.5),
  ];
}

/** What to put in a recipe. */
export const WORN = {
  top: 'uniform',
  bottom: 'uniform',
  feet: 'trainers',
  shoe: '#1c1d22',
  accent: '#2c2b31',
};
