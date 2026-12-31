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
import { boat } from '../study/boat';
import { HULLS } from '../study/look';
import { weld } from './weld';

/** The boats that get away: the one of the story, 14 m long, made light enough to fly seven of them. */
const TUNING = {
  /** One unit of the scene is 10 m, and the boats are drawn a little larger than they are. */
  scale: 0.135,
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
  /** The lamps under the hangar's roof fall on what stands in it: the hall's middle and half its size, and their light. */
  hall: { at: [-5.0, -0.55, 2.9], half: [1.2, 0.5, 2.2], light: [1.75, 1.32, 0.9], fades: 0.5 },
  /** What is left to see of one far off. */
  speck: new Color(2.4, 4, 6),
};

/** How black the boats are all over, once the last blast has gone over them: 0 to 1. */
export const scorched = { value: 0 };

const list = (v: readonly number[]) => `vec3(${v.map((k) => k.toFixed(3)).join(', ')})`;
/** From above the lamps, from below what the floor gives back. It ends at the opening. */
const HALL_LIGHT = `{
    vec3 place = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
    vec3 out1 = max(abs(place - ${list(TUNING.hall.at)}) - ${list(TUNING.hall.half)}, 0.0);
    float in1 = smoothstep(${TUNING.hall.fades.toFixed(2)}, 0.0, length(out1)), up1 = inverseTransformDirection(normal, viewMatrix).y;
    totalEmissiveRadiance += diffuseColor.rgb * ${list(TUNING.hall.light)} * in1 * (0.22 + 0.78 * smoothstep(-0.35, 1.0, up1));
  }`;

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
    if (HULLS)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `${HALL_LIGHT}\n#include <lights_physical_fragment>`,
      );
  };
  return m;
}

/** How much larger than one of its metres a boat's is, in the scene. */
export const BOAT_SCALE = TUNING.scale;
export function boats(many: number): Group[] {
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
    const speck = new Mesh(
      new SphereGeometry(1, 8, 6),
      new MeshBasicMaterial({ color: TUNING.speck }),
    );
    speck.name = 'speck';
    whole.add(inner, speck);
    return whole;
  });
}
