import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshStandardMaterial,
} from 'three';

/**
 * The captain and the officer as real people, in the two postures between which each of them moves. They come in a file of
 * their own that is not in the repository: the bridge keeps its simple figures without it.
 */
const TUNING = {
  /** How much of their own colour is left, against the lit room. */
  dark: 0.2,
  hair: 0.35,
  /** Whole numbers in the file for each centimetre, and for a hair's half width. */
  each: 128,
  hairs: 1000,
} as const;

export interface CrewPart {
  role: 'captain' | 'officer';
  geometry: BufferGeometry;
}
/** The file: the length of its list, the list, then for each person places and widths, directions, colours, corners. */
export function readCrew(file: ArrayBuffer): CrewPart[] {
  const long = new DataView(file).getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long))) as {
    role: CrewPart['role'];
    points: number;
    triangles: number;
  }[];
  let at = 4 + long;
  return list.map(({ role, points, triangles }) => {
    const places = new InterleavedBuffer(new Int16Array(file, at, points * 8), 8);
    at += points * 16;
    const ways = new InterleavedBuffer(new Int8Array(file, at, points * 8), 8);
    at += points * 8;
    const tint = new BufferAttribute(new Uint8Array(file, at, points * 4), 4, true);
    at += points * 4;
    const corners = new BufferAttribute(new Uint32Array(file, at, triangles * 3), 1);
    at += triangles * 12;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new InterleavedBufferAttribute(places, 3, 0));
    geometry.setAttribute('aWide', new InterleavedBufferAttribute(places, 1, 3));
    geometry.setAttribute('aThen', new InterleavedBufferAttribute(places, 3, 4));
    geometry.setAttribute('normal', new InterleavedBufferAttribute(ways, 3, 0, true));
    geometry.setAttribute('aBand', new InterleavedBufferAttribute(ways, 3, 4, true));
    geometry.setAttribute('aTint', tint);
    geometry.setIndex(corners);
    return { role, geometry };
  });
}

export interface CrewMember {
  whole: Group;
  /** 0: the first posture, 1: the second. */
  turned: { value: number };
}
export function crewMember({ geometry }: CrewPart): CrewMember {
  const turned = { value: 0 };
  const m = new MeshStandardMaterial({ roughness: 0.8, metalness: 0, side: 2 });
  m.customProgramCacheKey = () => 'bridge crew';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTurned = turned;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aWide; attribute vec3 aThen, aBand; attribute vec4 aTint; uniform float uTurned; varying vec3 vOwn;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = mix(position, aThen, uTurned) / ${TUNING.each.toFixed(1)};
        vOwn = aTint.rgb * aTint.rgb * ${TUNING.dark.toFixed(2)};
        // Hair is made of flat bands that turn to face whoever looks.
        if (aWide != 0.0) {
          vec3 eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz, side = cross(aBand, eye - transformed);
          transformed += side / max(length(side), 1e-4) * aWide / ${TUNING.hairs.toFixed(1)}; vOwn *= ${TUNING.hair.toFixed(2)};
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vOwn;');
  };
  const mesh = new Mesh(geometry, m);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  // The file is in centimetres.
  mesh.scale.setScalar(0.01);
  const whole = new Group();
  whole.add(mesh);
  return { whole, turned };
}
