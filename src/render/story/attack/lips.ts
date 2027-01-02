import {
  type BufferGeometry,
  type Data3DTexture,
  DoubleSide,
  Float32BufferAttribute,
  type Matrix4,
  Mesh,
  MeshStandardMaterial,
  BufferGeometry as Shape,
  Vector3,
} from 'three';
import { COLD, COOLS, MOLTEN } from './melt';
import {
  BEAM_WAY,
  CUT,
  CUT_FACE,
  CUT_RUN,
  cutPoint,
  PIECES,
  PROPOSED,
  pieceOf,
  WHEN,
} from './script';

/**
 * The hull is a thin skin of plates. Where the beam has gone, its thick steel has melted: along both sides of the wound
 * lies a lip, round and lumpy, that rolls over into the ship and sags there, with a ragged lower edge.
 */
const TUNING = {
  /** Places along the cut, and points across a lip. */
  along: 520,
  across: 18,
  /** The hull's height is read in strips beside the cut: how far out, how many, how far up and down it may lie. */
  strips: 7,
  out: 2.3,
  up: 0.5,
  down: 0.7,
  /** Which part of what stands there lies below the lip, 0 to 1. */
  under: 0.6,
  /** How far it lies on the hull, how high it stands, how deep the wall goes, and how ragged its lower edge is. */
  foot: 0.3,
  high: 0.1,
  deep: 0.5,
  ragged: 0.24,
  /** How many smooth and torn parts take turns along the cut. */
  parts: 17,
  lumps: 0.09,
  /** The side that shot 22 looks over is burnt away further, so that one sees into the ship. */
  open: 0.6,
  /**
   * Without weight the melt pulls itself into a round rim: how thick at least and how much more, how much a bead adds,
   * how far it rolls outward or inward, how far the thin skin behind it reaches, and how far round it goes.
   */
  rim: { thin: 0.055, more: 0.075, bead: 0.09, rolls: 0.1, skin: 0.34, round: 5.2 },
} as const;

const n = (x: number) => x.toFixed(4);
const vec = (p: Vector3) => `vec3(${p.toArray().map(n).join(', ')})`;

/** The cut does not lie square to the beam: how much further up the beam its end is than its start. */
const RISES = -CUT.to.clone().sub(CUT.from).dot(BEAM_WAY);

/** How far the edge of the wound is from its middle, in the shader: it needs `u`, `age` and `tGrain`. */
export function lipEdge(wide: number, read: 'texture' | 'textureLod', side: string): string {
  const grain = (at: string) =>
    `${read}(tGrain, (${at} + 0.5) / 32.0${read === 'texture' ? '' : ', 0.0'}).r`;
  return `${n(wide)} * (1.0 + ${n(TUNING.open)} * step(0.0, ${side})) * (0.35 + 0.65 * smoothstep(0.0, 0.4, age)) * (0.72 + 0.7 * ${grain(`vec3(u * 27.0, ${side} * 7.0, 1.0)`)} + 0.16 * ${grain(`vec3(u * 90.0, ${side} * 7.0, 6.0)`)})`;
}

/** How high the hull stands beside the cut, along the beam, by side, place and strip. */
export function heights(all: BufferGeometry[]): Float32Array {
  const { along, strips, out, up, down, under } = TUNING;
  const places = along + 1;
  const found: number[][] = Array.from({ length: 2 * places * strips }, () => []);
  const p = new Vector3();
  for (const g of all) {
    const at = g.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).sub(CUT.from);
      const [u, off] = [p.dot(CUT_RUN), p.dot(CUT_FACE)];
      const h = -p.dot(BEAM_WAY) - u * RISES;
      if (u < 0 || u > 1 || Math.abs(off) >= out || h > up || h < -down) continue;
      const strip = Math.floor((Math.abs(off) / out) * strips);
      found[((off < 0 ? 0 : 1) * places + Math.round(u * along)) * strips + strip]!.push(h);
    }
  }
  const raw = found.map((list) =>
    list.length ? list.sort((a, b) => a - b)[Math.floor((list.length - 1) * under)]! : Number.NaN,
  );
  // A place without a corner of a plate takes its neighbours', and the lip runs smoothly over the steps.
  const soft = new Float32Array(raw.length);
  for (let side = 0; side < 2; side++)
    for (let k = 0; k < strips; k++)
      for (let i = 0; i < places; i++) {
        let [sum, many] = [0, 0];
        for (let reach = 5; many === 0 && reach < places; reach *= 2)
          for (let j = Math.max(0, i - reach); j <= Math.min(places - 1, i + reach); j++) {
            const h = raw[(side * places + j) * strips + k]!;
            if (Number.isNaN(h)) continue;
            sum += h;
            many++;
          }
        soft[(side * places + i) * strips + k] = many ? sum / many : 0;
      }
  return soft;
}

/** It hangs into the ship, further in some places. */
const HANGS = `
    float roll = clamp(t / 0.5, 0.0, 1.0), wall = clamp((t - 0.5) / 0.5, 0.0, 1.0);
    // On the hull it is thin and wide. At the edge it is a thick bead. Inside it hangs, further in some places.
    float o = off + ${n(TUNING.foot)} * (0.6 + 0.9 * lobe) * (1.0 - roll) * (1.0 - roll) + 0.05 * sin(wall * 3.1416) - 0.14 * wall * (1.0 - 0.6 * lump);
    float h = hullAt(o) + grown * ${n(TUNING.high)} * (0.4 + 1.2 * lobe) * sin(roll * 2.4) * (1.0 - 0.5 * torn) - (0.03 + 0.03 * torn) * (1.0 - roll);
    h -= wall * wall * (0.4 + 0.6 * wall) * ${n(TUNING.deep)} * grown * (1.0 - ${n(TUNING.ragged)} + 0.35 * torn * (small - 0.3) * 3.0 + 2.2 * ${n(TUNING.ragged)} * smoothstep(0.35, 0.75, lump) + 0.35 * (small - 0.5));
    float bulge = ${n(TUNING.lumps)} * ((lump - 0.5) + 0.45 * (small - 0.5)) * smoothstep(0.0, 0.3, t);
    return mid + ${vec(CUT_FACE)} * side * (o - bulge * wall) - ${vec(BEAM_WAY)} * (h + u * ${n(RISES)} + bulge * (1.0 - wall));
  }`;
/** The rim as the melt leaves it where nothing weighs: a thick, round roll with beads on it, turned outward here and inward there. */
const ROLLED = `
    float skin = smoothstep(0.0, ${n(TUNING.rim.skin)}, t), turn = max(0.0, t - ${n(TUNING.rim.skin)}) / ${n(1 - TUNING.rim.skin)} * ${n(TUNING.rim.round)};
    float bead = smoothstep(0.62, 0.86, soft3(vec3(u * 118.0, side * 3.0, 7.0))), waves = soft3(vec3(u * 60.0, side * 5.0, 12.0));
    float thick = grown * (${n(TUNING.rim.thin)} + ${n(TUNING.rim.more)} * lobe + 0.03 * waves + ${n(TUNING.rim.bead)} * bead);
    float rolls = ${n(TUNING.rim.rolls)} * 2.6 * (soft3(vec3(u * 24.0, side * 13.0, 20.0)) - 0.5) + 0.35 * thick;
    float mid9 = off + 0.7 * thick, o = mid9 + (1.0 - skin) * ${n(TUNING.foot)} * (0.8 + 0.9 * lobe) + thick * (cos(1.5708 + turn) + 0.12 * (small - 0.5));
    float h = hullAt(o) + mix(-0.03, rolls * grown + thick * sin(1.5708 + turn), skin);
    return mid + ${vec(CUT_FACE)} * side * o - ${vec(BEAM_WAY)} * (h + u * ${n(RISES)});
  }`;
const VERTEX = (edge: string) => `
  attribute vec4 lAt; attribute vec4 lHigh; attribute vec3 lFar;
  uniform mat4 uPieces[${PIECES.length}]; uniform float uT; uniform highp sampler3D tGrain;
  varying vec3 vLip; varying float vAcross; varying float vAge; varying float vTorn;
  float soft3(vec3 x) { return textureLod(tGrain, (x + 0.5) / 32.0, 0.0).r; }
  ${COOLS}
  float hullAt(float off) {
    float s = clamp(abs(off) / ${n(TUNING.out)} * ${n(TUNING.strips)} - 0.5, 0.0, ${n(TUNING.strips - 1.001)}), i = floor(s), f = s - i;
    float a = i < 1.0 ? lHigh.x : i < 2.0 ? lHigh.y : i < 3.0 ? lHigh.z : i < 4.0 ? lHigh.w : i < 5.0 ? lFar.x : lFar.y;
    float b = i < 1.0 ? lHigh.y : i < 2.0 ? lHigh.z : i < 3.0 ? lHigh.w : i < 4.0 ? lFar.x : i < 5.0 ? lFar.y : lFar.z;
    return mix(a, b, f);
  }
  /** A point of the lip: how far along the cut, and how far across it, from the hull (0) over the edge and down inside (1). */
  vec3 lip(float u, float t, float side, float age) {
    vec3 mid = ${vec(CUT.from)} + ${vec(CUT_RUN)} / dot(${vec(CUT_RUN)}, ${vec(CUT_RUN)}) * u;
    float off = ${edge};
    float grown = smoothstep(0.0, 0.5, age), lump = soft3(vec3(u * 46.0, side * 5.0, t * 3.0)), lobe = soft3(vec3(u * 21.0, side * 9.0, 4.0)), small = soft3(vec3(u * 150.0, side * 3.0, t * 8.0));
    // Some parts have flowed and are smooth. Others were torn: thin sheet, jagged, and dark soon.
    float torn = smoothstep(0.5, 0.62, soft3(vec3(u * ${n(TUNING.parts)}, side * 11.0, 2.0))); vTorn = torn;
    lump = mix(0.5 + 0.35 * (lump - 0.5), lump, torn); small = mix(0.5, small, 0.25 + 0.75 * torn);
    ${PROPOSED.space ? ROLLED : HANGS}
  vec3 lipAt, lipOut;
  void makeLip() {
    float u = lAt.x, t = lAt.y, side = lAt.z, age = uT - (${n(WHEN.sweep)} + u * ${n(WHEN.sweepEnd - WHEN.sweep)});
    vAge = age; vAcross = t; lipAt = vec3(0.0); lipOut = vec3(0.0, 1.0, 0.0); vLip = vec3(0.0);
    if (age <= 0.0 || uT > ${n(WHEN.blast + 0.05)}) return;
    vec3 p = lip(u, t, side, age), a = lip(u + 0.0016, t, side, age) - p, b = lip(u, t + 0.03, side, age) - p;
    mat4 m = uPieces[int(lAt.w + 0.5)]; vLip = p; lipAt = (m * vec4(p, 1.0)).xyz; lipOut = mat3(m) * normalize(cross(a, b) * side + 1e-7);
  }`;

export function meltedLips(
  hull: BufferGeometry[],
  uniforms: {
    uT: { value: number };
    uPieces: { value: Matrix4[] };
    tGrain: { value: Data3DTexture };
  },
  wide: number,
): Mesh {
  const { along, across, strips } = TUNING;
  const high = heights(hull);
  const [at, near, far, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  for (let side = 0; side < 2; side++)
    for (let i = 0; i <= along; i++) {
      const c = cutPoint(i / along);
      const row = (side * (along + 1) + i) * strips;
      for (let k = 0; k <= across; k++) {
        at.push(i / along, k / across, side * 2 - 1, pieceOf(c.x, c.y, c.z, 0.5));
        near.push(...high.subarray(row, row + 4));
        far.push(...high.subarray(row + 4, row + 7));
        const v = at.length / 4 - 1;
        // Over a break of the ship no lip is stretched.
        const next = cutPoint((i + 1) / along);
        const same = pieceOf(c.x, c.y, c.z, 0.5) === pieceOf(next.x, next.y, next.z, 0.5);
        const w = across + 1;
        if (i < along && k < across && same) index.push(v, v + 1, v + w, v + 1, v + w + 1, v + w);
      }
    }
  const g = new Shape();
  g.setAttribute('position', new Float32BufferAttribute(new Float32Array((at.length / 4) * 3), 3));
  g.setAttribute('normal', new Float32BufferAttribute(new Float32Array((at.length / 4) * 3), 3));
  g.setAttribute('lAt', new Float32BufferAttribute(at, 4));
  g.setAttribute('lHigh', new Float32BufferAttribute(near, 4));
  g.setAttribute('lFar', new Float32BufferAttribute(far, 3));
  g.setIndex(index);
  const edge = lipEdge(wide, 'textureLod', 'side');
  const m = new MeshStandardMaterial({ color: '#141312', metalness: 0.4, roughness: 0.8 });
  m.side = DoubleSide;
  m.customProgramCacheKey = () => 'melted lips';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uCold: COLD });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX(edge)}`)
      .replace('#include <beginnormal_vertex>', 'makeLip(); vec3 objectNormal = lipOut;')
      .replace('#include <begin_vertex>', 'vec3 transformed = lipAt;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform highp sampler3D tGrain; varying vec3 vLip; varying float vAcross; varying float vAge; varying float vTorn;\n${COOLS}\n${MOLTEN}
        float g3(vec3 x) { return texture(tGrain, (x + 0.5) / 32.0).r; }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (vAge <= 0.0) discard;
        // Hottest at the very rim. From there it falls off evenly, over the hull and down inside, into dark metal.
        float place = exp(-pow(max(0.0, 0.5 - vAcross) / 0.16, 1.4)) * exp(-pow(max(0.0, vAcross - 0.62) / 0.2, 1.4)), thick = g3(vLip * 0.9);
        float heat = 1.02 * place * mix(0.55 + 0.3 * thick, 1.0, exp(-vAge * 0.25));
        if (uCold.x > 0.5) heat = patchy(heat, 0.6 * g3(vLip * 5.0) + 0.4 * g3(vLip * 17.0));
        outgoingLight = min(outgoingLight, vec3(0.8)) * mix(0.55, 0.12, smoothstep(0.0, 0.3, heat)) + molten(heat, abs(dot(normal, normalize(vViewPosition))));
        #include <opaque_fragment>`,
      );
  };
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}
