import { Color, MeshStandardMaterial, Vector4 } from 'three';
import glsl from './alien.glsl?raw';
import { patch } from './develop';
import { engraved } from './engraved';

/** The enemy's metal: dark, uneven alloys whose small structure comes from two pictures. See alien.glsl. */
const TUNING = {
  /** What each KIND of look.ts looks like: works, armour, bare metal, the second alloy, black vanes, heated metal, light. */
  base: ['#53514f', '#6f6f70', '#8f8f8f', '#4c4c50', '#1a1a1c', '#8b8580', '#000000'],
  /** How many units one picture of machinery and one of armour cover, and how deep the machinery is. */
  tile: [44, 34],
  deep: 2.2,
} as const;

export function alienMetal(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true });
  m.userData.base = TUNING.base.map((c) => new Color(c));
  const made = patch(m, (s) => {
    const { works, armour, metal } = engraved();
    Object.assign(s.uniforms, {
      ...{ tWorksA: { value: works[0] }, tWorksB: { value: works[1] } },
      ...{ tArmourA: { value: armour[0] }, tArmourB: { value: armour[1] } },
      tMetal: { value: metal },
      ...{ uTile: { value: new Vector4(...TUNING.tile, 0, 0) }, uDepth: { value: TUNING.deep } },
    });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 aPlate; varying vec4 vSkin; varying vec3 vShip; varying vec3 vFace;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSkin = aPlate; vShip = position; vFace = normal;
        #ifdef USE_INSTANCING
          vShip = (instanceMatrix * vec4(position, 1.0)).xyz; vFace = mat3(instanceMatrix) * normal;
        #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${glsl}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { vec3 at = -vViewPosition, px = dFdx(at), py = dFdy(at), up = normalize(vNormal); vec2 qx = dFdx(vSkin.xy), qy = dFdy(vSkin.xy);
          float turn = qx.x * qy.y - qx.y * qy.x; vec3 along = (px * qy.y - py * qx.y) * sign(turn), across = (py * qx.x - px * qy.x) * sign(turn);
          diffuseColor.rgb = alien(diffuseColor.rgb, normalize(at), up, normalize(along + 1e-9), normalize(across + 1e-9), max(length(fwidth(vShip)), 1e-5)); }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = gRough;',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = gMetal;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(normal + gLean);',
      );
  });
  const key = made.customProgramCacheKey();
  made.customProgramCacheKey = () => `${key} alien`;
  return made;
}
