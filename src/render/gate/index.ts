import {
  Color,
  Group,
  type InstancedMesh,
  type IUniform,
  type Mesh,
  type PerspectiveCamera,
  type Texture,
} from 'three';
import { GAME_COLORS } from '../core/palettes';
import { createFilm } from './film';
import { createIris } from './iris';
import { type GateUniforms, tile } from './parts';
import { createRings } from './rings';
import type { Design, GateMoment } from './types';

/** The gate out of a star system, in two designs. Its opening has radius 1: set its place, turn and scale. */
const TUNING = {
  shut: new Color('#ff4a26'),
  star: new Color('#ffc267'),
  /** How much of the opening's colour is white. */
  white: 0.35,
};

export const DESIGNS = ['iris', 'rings'] as const;
export type DesignId = (typeof DESIGNS)[number];
export type { GateMoment };

export interface Gate {
  readonly object: Group;
  /** Its own film of light, for what it costs to be timed. */
  readonly film: Mesh;
  /** `pixel` is the width of a pixel as an angle. `mirror` is what is round it, for its metal. */
  update(
    moment: GateMoment,
    camera: PerspectiveCamera,
    pixel: number,
    mirror: Texture | null,
  ): void;
  dispose(): void;
}

export function createGate(id: DesignId): Gate {
  const uniforms: GateUniforms = {
    uTime: { value: 0 } as IUniform<number>,
    uOpen: { value: 0 },
    uCharge: { value: 0 },
    uPix: { value: 0.001 },
    uState: { value: new Color() },
    uStar: { value: TUNING.star },
  };
  const map = tile();
  const design: Design = id === 'iris' ? createIris(uniforms) : createRings(uniforms, map);
  const film = createFilm(uniforms, map, design.through);
  const free = GAME_COLORS.anchor.clone().lerp(new Color(1, 1, 1), TUNING.white);
  const object = new Group();
  object.name = `gate-${id}`;
  object.add(design.object, film.mesh);
  const { uEye, uHole } = film.own;
  return {
    object,
    film: film.mesh,
    update(moment, camera, pixel, mirror) {
      uniforms.uTime.value = moment.time;
      uniforms.uOpen.value = moment.open;
      uniforms.uCharge.value = moment.charge;
      const turned = Math.min(1, moment.open * 3);
      uniforms.uState.value.copy(TUNING.shut).lerp(free, turned);
      uHole.value = design.update(moment);
      object.updateMatrixWorld();
      object.worldToLocal(uEye.value.setFromMatrixPosition(camera.matrixWorld));
      uniforms.uPix.value = pixel * uEye.value.length();
      for (const metal of design.metals)
        if (metal.envMap !== mirror) {
          metal.needsUpdate = !metal.envMap;
          metal.envMap = mirror;
        }
    },
    dispose() {
      object.removeFromParent();
      object.traverse((o) => {
        const mesh = o as Mesh | InstancedMesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const m of [mesh.material].flat()) m.dispose();
        if ('isInstancedMesh' in mesh) mesh.dispose();
      });
      map.dispose();
    },
  };
}
