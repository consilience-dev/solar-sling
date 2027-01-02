import {
  CircleGeometry,
  ClampToEdgeWrapping,
  Color,
  CustomBlending,
  DataTexture,
  FloatType,
  Group,
  type IUniform,
  LinearFilter,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RGBAFormat,
  type Texture,
  Vector2,
} from 'three';
import { SUN } from '../attack/script';
import curves from './curves.json';
import dropFile from './drop.bin?url&inline';
import dropMarks from './drop.glsl?raw';
import marks from './marks.glsl?raw';
import mirror from './mirror.glsl?raw';
import rayFile from './ray.bin?url&inline';
import rayMarks from './ray.glsl?raw';
import { bytesOf, type PartName, readShip } from './read';

/** The two small ships of the Titan: the Drop with eight seats, and the Ray for two, in which Taren gets away. */
const TUNING = {
  /** The torn corner: how far out it begins, in metres, how it slants, and how ragged it is. */
  broken: { at: 3.4, slants: 0.35, ragged: 0.5 },
  /** Half as wide as the gaps between plates are, in metres, and how much of the light they swallow. */
  seam: { half: 0.006, dark: 0.88 },
  /** Paint: pearl, over metal; below bare metal; the crew's orange. */
  paint: { top: '#cdd3da', belly: '#7d858e', stripe: '#c8430f', dark: '#0c0d0f' },
  metal: { top: 0.94, belly: 0.85 },
  rough: { top: 0.17, belly: 0.34 },
  /** The clear coat over it, and how strongly it mirrors the sky. */
  coat: { strength: 1, rough: 0.02, mirrors: 1.4 },
  glass: { colour: '#020304', hides: 0.66, mirrors: 1.8 },
  /** Light in the cabin, its screens, and the fire in the engines. */
  cabin: new Color(0.42, 0.31, 0.2),
  screen: new Color(0.25, 0.95, 1.4),
  fire: new Color(6, 11, 18),
  /** Its parts change to simpler ones when one metre of it is less than this many points of the picture. */
  detail: { near: 13, mid: 4 },
};
export type Kind = 'drop' | 'ray';
const KINDS = {
  drop: {
    file: dropFile,
    marks: dropMarks,
    curves: curves.drop,
    screens: [
      [-0.713, 0.45],
      [0.713, 0.45],
    ],
    dash: [3.3, -0.01],
  },
  ray: {
    file: rayFile,
    marks: rayMarks,
    curves: curves.ray,
    screens: [[0, 0.5]],
    dash: [2.5, 0.03],
  },
} as const;

const FLAME = new CircleGeometry(1, 40);
/** 0 to 1: how black it is burnt. Shared by all ships. */
export const burnt = { value: 0 };
/** 1: something has torn off the corner of a wing. Shared by all ships. */
export const broken = { value: 0 };

function curveMap(rows: readonly (readonly number[])[]): DataTexture {
  const t = new DataTexture(new Float32Array(rows.flat()), 256, 2, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
/** The Titan in what a surface mirrors. */
const mirrored = (coat: boolean) => `#include <lights_fragment_maps>
  { vec3 way = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix), from = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
    vec4 t = titan(from, way, material.roughness); radiance = mix(radiance, t.rgb, t.a);
    ${coat ? 't.a = smoothstep(0.0, 0.25, t.a); clearcoatRadiance = mix(clearcoatRadiance, t.rgb, t.a);' : ''} }`;
const vec = (c: Color) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
const n = (x: number) => x.toFixed(5);

/** The painted hull. `isWhole`: its glass is painted on, for ships far off. */
function hullPaint(
  kind: Kind,
  uniforms: Record<string, IUniform>,
  size: number,
  scale: number,
  isWhole: boolean,
): MeshPhysicalMaterial {
  const { seam, paint, metal, rough, coat } = TUNING;
  const m = new MeshPhysicalMaterial({
    ...{ color: '#ffffff', metalness: 1, roughness: 1, clearcoat: coat.strength },
    ...{ clearcoatRoughness: coat.rough, envMapIntensity: coat.mirrors },
  });
  m.customProgramCacheKey = () => `craft ${kind} ${isWhole}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt, vOut;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvAt = vec3(position.x, -position.z, position.y) * ${n(size / scale)}; vOut = vec3(normal.x, -normal.z, normal.y);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n#define SEAM ${n(seam.half)}\nvarying vec3 vAt, vOut; uniform float uBurnt, uBroken; uniform vec3 uSun;\n${mirror}\n${marks}\n${KINDS[kind].marks}`,
      )
      .replace(
        '#include <color_fragment>',
        `float left1 = uBroken > 0.5 ? ${n(TUNING.broken.at)} - vAt.x - ${n(TUNING.broken.slants)} * vAt.z - ${n(TUNING.broken.ragged)} * (abs(fract(vAt.z * 1.7) - 0.5) + 0.6 * abs(fract(vAt.z * 4.3 + 0.2) - 0.5)) : 9.0;
        if (left1 < 0.0) discard;
        Skin skin1 = skin(vAt, normalize(vOut));
        float pane1 = ${isWhole ? 'fill(-skin1.glass)' : '0.0'}, seal = fill(-0.045 - skin1.glass) * (1.0 - pane1), plain = (1.0 - skin1.belly) * (1.0 - skin1.stripe);
        diffuseColor.rgb = mix(${vec(new Color(paint.top))} * (1.0 + skin1.tone), ${vec(new Color(paint.belly))} * (1.0 + 2.0 * skin1.tone), skin1.belly);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${vec(new Color(paint.stripe))}, skin1.stripe);
        float black = max(max(skin1.dark, seal), max(pane1, skin1.gloss));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${vec(new Color(paint.dark))} * (1.0 - 0.7 * pane1), black);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55), skin1.lamp * (1.0 - skin1.dark));
        diffuseColor.rgb *= 1.0 - uBurnt * 0.93;
        diffuseColor.rgb *= 0.12 + 0.88 * smoothstep(0.0, 0.5, left1);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = mix(mix(${n(rough.top)}, ${n(rough.belly)}, skin1.belly), 0.7, skin1.dark); roughnessFactor = mix(roughnessFactor, 0.4, max(seal, skin1.gloss)); roughnessFactor = mix(roughnessFactor, 0.8, uBurnt);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `float metalnessFactor = mix(mix(${n(metal.top)}, ${n(metal.belly)}, skin1.belly), 0.1, skin1.stripe) * (1.0 - black);`,
      )
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;')
      .replace(
        '#include <emissivemap_fragment>',
        `totalEmissiveRadiance += vec3(5.0, 1.3, 0.2) * smoothstep(0.1, 0.0, left1); totalEmissiveRadiance += skin1.light * (1.0 - uBurnt)${isWhole ? ` + pane1 * ${vec(TUNING.cabin)} * 0.06 * (1.0 - uBurnt)` : ''};`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>\nmaterial.clearcoat *= (1.0 - skin1.dark) * (1.0 - 0.9 * uBurnt);`,
      )
      .replace('#include <lights_fragment_maps>', mirrored(true))
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight *= 1.0 - ${n(seam.dark)} * skin1.seam;\n#include <opaque_fragment>`,
      );
  };
  return m;
}

/** Seats, people, engines, legs: each corner has its colour and says how much it shines. */
function partPaint(
  uniforms: Record<string, IUniform>,
  more: string,
  shade = '',
): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.customProgramCacheKey = () => `craft part ${more}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 aPaint; varying vec4 vPaint; varying vec3 vAt;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPaint = aPaint; vAt = position * uSize;',
      )
      .replace('#include <common>', '#include <common>\nuniform float uSize;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec4 vPaint; varying vec3 vAt; uniform float uBurnt, uFire;',
      )
      .replace(
        '#include <color_fragment>',
        `diffuseColor.rgb = pow(vPaint.rgb, vec3(2.2)) * (1.0 - 0.9 * uBurnt);${shade}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 1.0 - 0.85 * vPaint.a;')
      .replace(
        '#include <metalnessmap_fragment>',
        'float metalnessFactor = smoothstep(0.55, 0.65, vPaint.a);',
      )
      .replace('#include <emissivemap_fragment>', more);
  };
  return m;
}

export interface Craft extends Group {
  /** Chooses its parts. `dots`: how many points of the picture one of its metres is. */
  detail(dots: number): void;
  /** How brightly its engines burn: 1 as it flies on. */
  drive(hard: number): void;
  legs(areOut: boolean): void;
  /** What its hull and glass mirror. */
  mirror(sky: Texture): void;
}

/** Makes ships of one kind that share all they are made of. Its nose toward -z, one unit is 1 m. */
export function shipyard(kind: Kind): {
  build(): Craft;
  /** Mouths of its engines, in metres. */
  nozzles: [number, number, number][];
  ground: number;
} {
  const own = KINDS[kind];
  const { head, geometry } = readShip(bytesOf(own.file));
  const [mouth] = head.nozzles;
  const uniforms: Record<string, IUniform> = {
    tCurves: { value: curveMap(own.curves.rows) },
    uSpan: { value: new Vector2(own.curves.from, own.curves.long) },
    ...{
      uBroken: broken,
      uBurnt: burnt,
      uSize: { value: head.reach },
      uFire: { value: 1 },
      uSun: { value: SUN },
    },
  };
  const skin = hullPaint(kind, uniforms, head.reach, head.scale, false);
  const whole = hullPaint(kind, uniforms, head.reach, head.scale, true);
  const { glass: g, cabin, screen, fire } = TUNING;
  const glass = new MeshPhysicalMaterial({
    ...{ color: g.colour, roughness: 0.02, metalness: 0, ior: 1.7, transparent: true },
    ...{ opacity: g.hides, depthWrite: false, envMapIntensity: g.mirrors },
    ...{ blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
  });
  glass.customProgramCacheKey = () => 'craft glass';
  glass.onBeforeCompile = (s) => {
    s.uniforms.uSun = uniforms.uSun!;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uSun;\n${mirror}`)
      .replace('#include <lights_fragment_maps>', mirrored(false));
  };
  const room = partPaint(
    uniforms,
    `totalEmissiveRadiance += diffuseColor.rgb * ${vec(cabin)} * (0.55 + 0.45 * inverseTransformDirection(normal, viewMatrix).y) * (1.0 - uBurnt);`,
  );
  const inside = mouth![5];
  const hotPaint = (own: typeof uniforms) =>
    partPaint(
      own,
      `{ float deep = 1.0 - smoothstep(${n(inside)}, ${n(mouth![2] + 0.12)}, vAt.z); totalEmissiveRadiance += vec3(0.25, 0.62, 1.25) * deep * deep * deep * 3.0 * uFire * (1.0 - uBurnt); }`,
      // Little of the sky gets into its mouth.
      `diffuseColor.rgb *= 0.2 + 0.8 * smoothstep(${n(mouth![2] - 0.25)}, ${n(mouth![2] + 0.12)}, vAt.z);`,
    );
  const cold = partPaint(uniforms, '');
  const shown = new MeshBasicMaterial({ color: screen });
  const disc = new PlaneGeometry(1, 1);
  const nozzles = head.nozzles.flatMap(([x, y, z]): [number, number, number][] => [
    [-x, y, z],
    [x, y, z],
  ]);
  const build = (): Craft => {
    const ship = new Group();
    // Each ship has engines of its own, so that one can light them while another drifts.
    const uFire = { value: 1 };
    const hot = hotPaint({ ...uniforms, uFire });
    const flame = new MeshBasicMaterial({ color: fire });
    const add = (name: PartName, material: Material, casts = false) => {
      const mesh = new Mesh(geometry[name], material);
      mesh.scale.setScalar(head.reach);
      mesh.name = name;
      mesh.castShadow = casts;
      mesh.receiveShadow = !material.transparent;
      ship.add(mesh);
      return mesh;
    };
    const near = [add('hull', skin), add('room', room), add('pilot', room)];
    const pane = add('glass', glass);
    pane.renderOrder = 5;
    near.push(pane);
    const [mid, far] = [add('mid', whole, true), add('far', whole, true)];
    const engine = add('engine', hot);
    const legs = add('legs', cold);
    legs.visible = false;
    for (const [x, y, , w, h, z] of head.nozzles)
      for (const side of [-1, 1]) {
        const f = new Mesh(FLAME, flame);
        f.position.set(side * x, y, z - 0.02);
        f.scale.set(w * 1.02, h * 1.02, 1);
        ship.add(f);
      }
    const [ahead, high] = own.dash;
    for (const [x, w] of own.screens) {
      const p = new Mesh(disc, shown);
      p.position.set(x, high + 0.11, -ahead + 0.16);
      p.scale.set(w, 0.15, 1);
      p.rotation.x = -0.5;
      ship.add(p);
      near.push(p);
    }
    const detail = (dots: number) => {
      const { detail: d } = TUNING;
      const isNear = dots > d.near;
      for (const o of near) o.visible = isNear;
      mid.visible = !isNear && dots > d.mid;
      far.visible = !isNear && !mid.visible;
      engine.visible = dots > d.mid;
    };
    detail(1e3);
    return Object.assign(ship, {
      detail,
      /** How brightly its engines burn: 1 as it flies on. */
      drive: (hard: number) => {
        uFire.value = hard;
        flame.color.copy(fire).multiplyScalar(hard);
      },
      legs: (areOut: boolean) => {
        legs.visible = areOut;
      },
      mirror: (sky: Texture) => {
        for (const m of [skin, whole, glass, hot, cold]) m.envMap = sky;
      },
    });
  };
  return { build, nozzles, ground: head.ground };
}
