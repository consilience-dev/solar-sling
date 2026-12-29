import {
  BufferAttribute,
  BufferGeometry,
  type Color,
  DataTexture,
  Group,
  HalfFloatType,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshStandardMaterial,
  RGBAFormat,
  type Vector3,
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

/** How the four of them move on the bridge: the list, then each one's bones, so many poses a second, as half floats. */
export interface Moves {
  /** The first pose, in seconds of the shot in which they are first seen, and how many a second. */
  from: number;
  fps: number;
  people: { who: string; bones: number; poses: number; data: Uint16Array }[];
}
export function readMoves(file: ArrayBuffer): Moves {
  const long = new DataView(file).getUint32(0, true);
  const { from, fps, people } = JSON.parse(
    new TextDecoder().decode(new Uint8Array(file, 4, long)),
  ) as Moves;
  let at = 4 + long;
  for (const one of people) {
    const many = one.bones * 12 * one.poses;
    one.data = new Uint16Array(file, at, many);
    at += many * 2;
  }
  return { from, fps, people };
}
/** One person of the hallway's crew, as the engine for inside keeps them: at rest, with the bones that hold each point. */
export function readPerson(file: ArrayBuffer, points: number, triangles: number): BufferGeometry {
  const g = new BufferGeometry();
  const bytes = (row: number) => 8 * points + row * 4 * points;
  const places = new InterleavedBuffer(new Int16Array(file, 0, points * 4), 4);
  g.setAttribute('position', new InterleavedBufferAttribute(places, 3, 0));
  g.setAttribute('aWide', new InterleavedBufferAttribute(places, 1, 3));
  g.setAttribute('normal', new BufferAttribute(new Int8Array(file, bytes(0), points * 4), 4, true));
  g.setAttribute('aBand', new BufferAttribute(new Int8Array(file, bytes(1), points * 4), 4, true));
  g.setAttribute('aBones', new BufferAttribute(new Uint8Array(file, bytes(2), points * 4), 4));
  g.setAttribute('aHold', new BufferAttribute(new Uint8Array(file, bytes(3), points * 4), 4, true));
  g.setAttribute('aTint', new BufferAttribute(new Uint8Array(file, bytes(4), points * 4), 4, true));
  // Two more rows are only for pictures from close by.
  const index = points > 65535 ? Uint32Array : Uint16Array;
  g.setIndex(new BufferAttribute(new index(file, bytes(7), triangles * 3), 1));
  return g;
}
/** The light of the alarm lamp at a place in the room, on a face that looks along `n`. */
export const lampLight = (at: { x: number; y: number; z: number }) => `
  uniform vec3 uLamp;
  vec3 lampLight(vec3 p, vec3 n) {
    vec3 way = vec3(${at.x.toFixed(2)}, ${at.y.toFixed(2)}, ${at.z.toFixed(2)}) - p; float d2 = dot(way, way);
    return uLamp * max(0.0, dot(normalize(n), way / sqrt(d2))) / (0.15 + d2);
  }`;

/** Somebody who moves by recorded steps. `moment`: which pose, with its share of the next one. */
export function movingMember(
  geometry: BufferGeometry,
  { bones, poses, data }: Moves['people'][number],
  lamp: { value: Color },
  { tall, floor, lampAt }: { tall: number; floor: number; lampAt: Vector3 },
): { mesh: Mesh; moment: { value: number } } {
  const map = new DataTexture(data, bones * 3, poses, RGBAFormat, HalfFloatType);
  map.needsUpdate = true;
  const moment = { value: 0 };
  const m = new MeshStandardMaterial({ roughness: 0.8, metalness: 0, side: 2 });
  m.customProgramCacheKey = () => 'bridge crew moves';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uMoment: moment, tMoves: { value: map }, uLamp: lamp });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aWide; attribute vec4 aBand, aBones, aHold, aTint; uniform float uMoment; uniform highp sampler2D tMoves;
        varying vec3 vOwn; varying vec3 vRoom; varying vec3 vWay;
        vec4 row(float bone, int k) {
          ivec2 at = ivec2(int(bone) * 3 + k, int(uMoment));
          return mix(texelFetch(tMoves, at, 0), texelFetch(tMoves, at + ivec2(0, 1), 0), fract(uMoment));
        }
        vec4 held(int k) { return row(aBones.x, k) * aHold.x + row(aBones.y, k) * aHold.y + row(aBones.z, k) * aHold.z + row(aBones.w, k) * aHold.w; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec4 b0 = held(0), b1 = held(1), b2 = held(2);
        vec3 objectNormal = vec3(dot(b0.xyz, normal), dot(b1.xyz, normal), dot(b2.xyz, normal));`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec4 rest = vec4(position / ${(TUNING.each * 100).toFixed(1)}, 1.0);
        vec3 transformed = vec3(dot(b0, rest), dot(b1, rest), dot(b2, rest));
        vOwn = aTint.rgb * aTint.rgb * ${TUNING.dark.toFixed(2)};
        // Hair is made of flat bands that turn to face whoever looks.
        if (aWide != 0.0) {
          vec3 band = vec3(dot(b0.xyz, aBand.xyz), dot(b1.xyz, aBand.xyz), dot(b2.xyz, aBand.xyz));
          vec3 eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz, side = cross(band, eye - transformed);
          transformed += side / max(length(side), 1e-4) * aWide / ${(TUNING.hairs * 100).toFixed(1)}; vOwn *= ${TUNING.hair.toFixed(2)};
        }
        vRoom = transformed * ${tall.toFixed(3)} + vec3(0.0, ${floor.toFixed(3)}, 0.0); vWay = objectNormal;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vOwn; varying vec3 vRoom; varying vec3 vWay;\n${lampLight(lampAt)}`,
      )
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vOwn;')
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += (vOwn + 0.01) * lampLight(vRoom, gl_FrontFacing ? vWay : -vWay);',
      );
  };
  const mesh = new Mesh(geometry, m);
  mesh.frustumCulled = false;
  mesh.position.y = floor;
  mesh.scale.setScalar(tall);
  return { mesh, moment };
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
