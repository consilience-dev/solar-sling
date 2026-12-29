import {
  Color,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  type Texture,
} from 'three';
import { burnt, type Craft, shipyard } from '../ships/craft';
import { boat, NOZZLES as OLD } from '../study/boat';
import { PROPOSED } from './script';
import { weld } from './weld';

/** The boats that get away: the one of the story, 14 m long, made light enough to fly seven of them. */
const TUNING = {
  /** One unit of the scene is 10 m, and the boats are drawn a little larger than they are. */
  scale: PROPOSED.ships ? 0.1 : 0.135,
  /** How much of the engines' light is left, so that it stays inside the nozzles. */
  engine: 0.8,
  /** From here back the hull is black with what the engines throw out. */
  soot: { from: 2.2, to: 5 },
  /** How much of the slope at the rims of its plates is left. */
  rims: 0.16,
  /** They fade once a point of the picture is as large as they are. Narrower ones would be drawn as dots. */
  fine: { gone: 1, whole: 0.3 },
  /** The light in the cabin, behind the two who fly it. */
  cabin: new Color(0.75, 0.52, 0.3),
  /** How strongly the lamps on its panel shine. */
  panel: 2.4,
  /** What is left to see of one far off. */
  speck: new Color(2.4, 4, 6),
};

/** How black the boats are all over, once the last blast has gone over them: 0 to 1. */
export const scorched = PROPOSED.ships ? burnt : { value: 0 };

/** Dirt behind the arms and round the engines. */
function sooty(m: MeshStandardMaterial): Material {
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.vertexColors = true;
  m.customProgramCacheKey = () => `${key} boat`;
  m.onBeforeCompile = (s, renderer) => {
    was.call(m, s, renderer);
    const { from, to } = TUNING.soot;
    s.uniforms.uScorched = scorched;
    s.fragmentShader = `uniform float uScorched;\n${s.fragmentShader}`;
    // Close by, the rims of its plates must not all catch the sun at once, like drawn lines.
    const rims = 'normal + uSeam *';
    if (!s.fragmentShader.includes(rims)) throw new Error('the plates have no rims to soften');
    s.fragmentShader = s.fragmentShader.replace(
      rims,
      `normal + ${TUNING.rims.toFixed(2)} * uSeam *`,
    );
    for (const r of ['r1', 'r2']) {
      const fades = `smoothstep(${r} * 3.0, ${r}, gPix)`;
      if (!s.fragmentShader.includes(fades)) throw new Error('the rims of the plates do not fade');
      s.fragmentShader = s.fragmentShader.replace(
        fades,
        `smoothstep(${r} * ${TUNING.fine.gone.toFixed(2)}, ${r} * ${TUNING.fine.whole.toFixed(2)}, gPix)`,
      );
    }
    s.fragmentShader = s.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `diffuseColor.rgb *= 1.0 - 0.8 * smoothstep(${from.toFixed(2)}, ${to.toFixed(2)}, vShip.z + 1.6 * (pf(vShip * vec3(3.0, 3.0, 0.7)) - 0.5));
      diffuseColor.rgb *= 1.0 - uScorched * (0.6 + 0.4 * pf(vShip * 2.2));
      #include <roughnessmap_fragment>`,
    );
  };
  return m;
}

/** How much larger than one of its metres a boat's is, in the scene. */
export const BOAT_SCALE = TUNING.scale;
const RAY = PROPOSED.ships ? shipyard('ray') : null;
/** Where the fire comes out of his. */
export const NOZZLES = RAY ? RAY.nozzles : OLD;
/** The new ones: the last is his, a Ray. The others are Drops. */
function fleet(many: number, ray: ReturnType<typeof shipyard>): Group[] {
  const drop = shipyard('drop');
  return Array.from({ length: many }, (_, i) => {
    const whole = new Group();
    const craft = (i === many - 1 ? ray : drop).build();
    craft.scale.setScalar(TUNING.scale);
    whole.add(craft, light());
    whole.userData.craft = craft;
    return whole;
  });
}
/** All that is seen of one far off. */
function light(): Mesh {
  const speck = new Mesh(
    new SphereGeometry(1, 8, 6),
    new MeshBasicMaterial({ color: TUNING.speck }),
  );
  speck.name = 'speck';
  return speck;
}
export const craftOf = (boat: Group): Craft | undefined => boat.userData.craft;

export function boats(many: number): Group[] {
  if (RAY) return fleet(many, RAY);
  const one = boat();
  const isSign = (o: unknown) =>
    ((o as Mesh).material as { map?: Texture | null } | undefined)?.map != null;
  for (const o of one.children.filter(isSign)) one.remove(o);
  for (const o of one.children) {
    const m = (o as Mesh).material;
    if (!(m instanceof MeshBasicMaterial)) continue;
    m.color.multiplyScalar(o.position.z > 4 ? TUNING.engine : o.position.z > -4 ? TUNING.panel : 1);
  }
  const lamp = new Mesh(
    new PlaneGeometry(1.7, 0.5),
    new MeshBasicMaterial({ color: TUNING.cabin }),
  );
  lamp.position.set(0, 1.15, -1.1);
  lamp.rotation.y = Math.PI;
  one.add(lamp);
  const parts = weld(one, false).map(({ geometry, material, isLight }) => {
    const own = isLight ? new MeshBasicMaterial({ vertexColors: true }) : material;
    const isPlated = !isLight && material.customProgramCacheKey() !== 'plain';
    if (isPlated) sooty(material as MeshStandardMaterial);
    return { geometry, material: own, isLight };
  });
  return Array.from({ length: many }, () => {
    const whole = new Group();
    const inner = new Group();
    inner.scale.setScalar(TUNING.scale);
    for (const { geometry, material, isLight } of parts) {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = !isLight && !material.transparent;
      if (material.transparent) mesh.renderOrder = 5;
      inner.add(mesh);
    }
    whole.add(inner, light());
    return whole;
  });
}
