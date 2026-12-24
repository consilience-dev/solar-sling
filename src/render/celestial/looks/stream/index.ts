import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  GLSL3,
  Group,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import { bodies } from '@/sim';
import { starTint } from '../../../bodies/star/tempColor';
import noiseChunk from '../../../worlds/glsl/world-noise.glsl?raw';
import { NOISE_CELLS } from '../../../worlds/noise';
import { dwarfColours } from '../../shared/dwarf-colours';
import { borrowNoise, returnNoise } from '../../shared/noise';
import type { Look } from '../../types';
import discFrag from './disc.frag.glsl?raw';
import discVert from './disc.vert.glsl?raw';
import { type Fall, fallOver } from './fall';
import gasFrag from './gas.frag.glsl?raw';
import gasVert from './gas.vert.glsl?raw';

const TUNING = {
  /**
   * Half as wide as this at the neck, where it is widest and at the end, in distances between the two. It begins as thin
   * as the tip of the star that it leaves.
   */
  wide: { neck: 0.022, most: 0.055, end: 0.026 },
  /** It is at its widest after this share of its way. */
  opens: 0.4,
  shells: [0.35, 0.68, 1],
  corners: 20,
  disc: { layers: [-1.2, -0.6, 0, 0.6, 1.2], rings: 40, corners: 160, thick: 0.03 },
  /** The gas is painted between these heats, K. */
  hottest: 26_000,
  deep: 1.8,
  /** Colour of the gas that joins a disc. */
  edge: new Color(1, 0.5, 0.2),
  order: { disc: -680, gas: -670 },
  spread: 7,
};

/** Hollow tubes along the fall, one in the other. */
function tubes({ places }: Fall): BufferGeometry {
  const { shells, corners, wide } = TUNING;
  const position: number[] = [];
  const spot: number[] = [];
  const side: number[] = [];
  const index: number[] = [];
  const along: number[] = [];
  const last = places.length - 1;
  const ways = [0];
  for (let i = 1; i <= last; i++) {
    const [a, b] = [places[i - 1]!, places[i]!];
    ways.push(ways[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const halfWide = (f: number): number => {
    const { opens } = TUNING;
    const [from, to, share] =
      f < opens
        ? [wide.neck, wide.most, f / opens]
        : [wide.most, wide.end, (f - opens) / (1 - opens)];
    return from + (to - from) * share * share * (3 - 2 * share);
  };
  shells.forEach((shell, s) => {
    places.forEach(({ x, y, t }, i) => {
      const [a, b] = [places[Math.max(0, i - 1)]!, places[Math.min(last, i + 1)]!];
      const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const [nx, ny] = [-(b.y - a.y) / long, (b.x - a.x) / long];
      const f = ways[i]! / ways[last]!;
      const r = shell * halfWide(f);
      for (let k = 0; k <= corners; k++) {
        const angle = (2 * Math.PI * k) / corners;
        const [c, d] = [Math.cos(angle), Math.sin(angle)];
        position.push(x + nx * c * r, y + ny * c * r, d * r);
        side.push(nx * c, ny * c, d);
        spot.push(t, angle, s);
        along.push(f);
        if (i === last || k === corners) continue;
        const at = (s * places.length + i) * (corners + 1) + k;
        const next = at + corners + 1;
        index.push(at, next, at + 1, at + 1, next, next + 1);
      }
    });
  });
  const all = new BufferGeometry();
  all.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  all.setAttribute('aSpot', new BufferAttribute(new Float32Array(spot), 3));
  all.setAttribute('aAlong', new BufferAttribute(new Float32Array(along), 1));
  all.setAttribute('aSide', new BufferAttribute(new Float32Array(side), 3));
  all.setIndex(index);
  return all;
}

/** Flat rings above each other, which together have a thickness. */
function plates(inner: number, outer: number): BufferGeometry {
  const { layers, rings, corners } = TUNING.disc;
  const position: number[] = [];
  const layer: number[] = [];
  const index: number[] = [];
  layers.forEach((height, s) => {
    for (let i = 0; i <= rings; i++)
      for (let k = 0; k <= corners; k++) {
        const r = inner + (outer - inner) * (i / rings);
        const a = (2 * Math.PI * k) / corners;
        // A little too large, so that its flat sides lie outside the round edge.
        const reach = i === rings ? r * 1.002 : r;
        position.push(reach * Math.cos(a), reach * Math.sin(a), 0);
        layer.push(height);
        if (i === rings || k === corners) continue;
        const at = (s * (rings + 1) + i) * (corners + 1) + k;
        const next = at + corners + 1;
        index.push(at, next, at + 1, at + 1, next, next + 1);
      }
  });
  const all = new BufferGeometry();
  all.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  all.setAttribute('aLayer', new BufferAttribute(new Float32Array(layer), 1));
  all.setIndex(index);
  return all;
}

/** The gas between two stars of which the first is full to the brim: a stream, and where it ends, a disc. */
const look: Look = {
  make(ctx, [giver, taker], partners) {
    if (!giver || !taker || !partners) throw new Error('a stream needs a pair');
    const { apart, seconds, normal } = partners;
    const ratio = taker.body.mass / giver.body.mass;
    const neck = bodies.balancePoint(giver.body.mass, taker.body.mass);
    const fall = fallOver(neck, ratio, taker.radius / apart, bodies.lobeOf(ratio));
    const rng = makeRng(giver.body.seed ?? 1).fork('stream');
    const deepen = (c: Color) =>
      c.setRGB(c.r ** TUNING.deep, c.g ** TUNING.deep, c.b ** TUNING.deep);
    const uniforms = {
      ...ctx.shared,
      uWorldNoise: { value: borrowNoise() },
      uClock: { value: 0 },
      /** A turn of the pair is 2 pi of the fall's clock. */
      uFlow: { value: (2 * Math.PI) / seconds },
      uSpan: { value: apart },
      /** It leaves in the colour of its star. */
      uCool: {
        value:
          giver.body.kind === 'whiteDwarf'
            ? dwarfColours(giver.body.kelvin ?? 0).edge
            : deepen(starTint(giver.body.kelvin ?? 5000)),
      },
      uHotter: {
        value: deepen(starTint(Math.min(TUNING.hottest, 1.8 * (taker.body.kelvin ?? 9000)))),
      },
      uSeed: {
        value: new Vector3(rng.float(), rng.float(), rng.float()).multiplyScalar(TUNING.spread),
      },
    };
    ctx.registerChunk('world_noise', noiseChunk);
    const object = new Group();
    object.matrixAutoUpdate = false;
    const add = (
      name: string,
      shape: BufferGeometry,
      vert: string,
      frag: string,
      own: object,
      order: number,
    ) => {
      const mesh = new Mesh(
        shape,
        new ShaderMaterial({
          ...{ name: `celestial-${name}`, glslVersion: GLSL3 },
          defines: { NOISE_CELLS: NOISE_CELLS.toFixed(1) },
          ...{ vertexShader: ctx.glsl(vert), fragmentShader: ctx.glsl(frag) },
          uniforms: { ...uniforms, ...own },
          ...{ transparent: true, depthWrite: false, side: 2, blending: CustomBlending },
          ...{ blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
        }),
      );
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.name = name;
      object.add(mesh);
      return mesh;
    };
    const end = fall.places.at(-1)!;
    const strike = new Vector2(end.x - 1, end.y).normalize();
    const meshes = [
      add(
        'stream',
        tubes(fall),
        gasVert,
        gasFrag,
        {
          uFull: { value: end.t },
          /** Into a disc it melts, and glows less than where it falls all the way. */
          uMelts: { value: fall.disc ? 1 : 0 },
          ...(fall.disc && { uHotter: { value: TUNING.edge } }),
        },
        TUNING.order.gas,
      ),
    ];
    if (fall.disc) {
      const inner = Math.max(taker.radius / apart, fall.disc * 0.05);
      meshes.push(
        add(
          'star-disc',
          plates(inner, fall.disc),
          discVert,
          discFrag,
          {
            uEdges: { value: new Vector2(inner, fall.disc) },
            uStrike: { value: new Vector3(strike.x, strike.y, ratio / (1 + ratio)) },
            uThick: { value: TUNING.disc.thick },
          },
          TUNING.order.disc,
        ),
      );
    }
    const [x, y, basis] = [new Vector3(), new Vector3(), new Matrix4()];
    return {
      object,
      update({ time }) {
        uniforms.uClock.value = time;
        x.copy(taker.position).sub(giver.position).normalize();
        y.crossVectors(normal, x);
        object.matrix.copy(basis.makeBasis(x, y, normal)).scale(new Vector3(apart, apart, apart));
        object.matrix.setPosition(giver.position);
        object.matrixWorldNeedsUpdate = true;
      },
      ...(!fall.disc && {
        hits: (way: Vector3) => way.copy(x).multiplyScalar(strike.x).addScaledVector(y, strike.y),
      }),
      lightOn: () => [],
      dispose() {
        object.removeFromParent();
        for (const mesh of meshes) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        returnNoise();
      },
    };
  },
};
export default look;
