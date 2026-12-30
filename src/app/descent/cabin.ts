import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { HullMaker } from '@/render/voyage';
import { METRES } from '@/render/voyage/scale';

/** A plain cabin in place of the ship, seen from inside: the proof that a room in metres and the planet share one picture. */
const TUNING = {
  /** Where the eye stands in the cabin, m: floor is y 0, nose is -z. */
  eye: [0, 1.65, 1.2] as const,
  order: 20,
  /** How bright the star's patch and the unlit walls are, in the picture's own units. */
  ...{ sun: 1.6, dim: 0.22 },
};
type P = readonly [number, number, number];
const frag = `
uniform vec3 uSunL; uniform vec3 uStar; varying vec3 vP; varying vec3 vN; varying vec3 vC;
bool thru(vec3 P, vec3 L) { vec3 h; float t;
  if (abs(L.x) > 1e-4) { t = (sign(L.x) * 2.0 - P.x) / L.x; h = P + L * t; if (t > 0.0 && abs(h.z) < 2.0 && h.y > 0.9 && h.y < 1.9) return true; }
  if (L.z < -1e-4) { t = (-4.0 - P.z) / L.z; h = P + L * t; if (t > 0.0 && abs(h.x) < 1.4 && h.y > 0.9 && h.y < 1.9) return true; }
  return false; }
void main() {
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  float nl = max(dot(N, uSunL), 0.0);
  float lit = (nl > 0.0 && thru(vP + N * 0.01, uSunL)) ? 1.0 : 0.0;
  gl_FragColor = vec4(vC * (${TUNING.dim} + uStar * ${TUNING.sun} * nl * lit), 1.0);
}`;
const vert = `
attribute vec3 aColor; attribute vec3 aRoom; varying vec3 vP; varying vec3 vN; varying vec3 vC;
void main() { vP = aRoom; vN = normal; vC = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const makeCabin: HullMaker = () => {
  const pos: number[] = [];
  const room: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const quad = (a: P, b: P, c: P, d: P, color: P) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const p of [a, b, c, a, c, d]) {
      room.push(...p);
      pos.push(...p.map((x, i) => (x - TUNING.eye[i]!) / METRES));
      nor.push(...n);
      col.push(...color);
    }
  };
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: P) => {
    for (const z of [z0, z1]) quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], c);
    for (const x of [x0, x1]) quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], c);
    for (const y of [y0, y1]) quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], c);
  };
  const WALL: P = [0.62, 0.64, 0.66];
  const FLOOR: P = [0.3, 0.32, 0.35];
  const CEIL: P = [0.72, 0.73, 0.74];
  const TRIM: P = [0.85, 0.5, 0.18];
  const DARK: P = [0.2, 0.22, 0.25];
  const xw = (x: number, z0: number, z1: number, y0: number, y1: number, c: P) =>
    quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], c);
  const zw = (z: number, x0: number, x1: number, y0: number, y1: number, c: P) =>
    quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], c);
  quad([-2, 0, -4], [2, 0, -4], [2, 0, 4], [-2, 0, 4], FLOOR);
  quad([-2, 2.4, -4], [2, 2.4, -4], [2, 2.4, 4], [-2, 2.4, 4], CEIL);
  for (const x of [-2, 2]) {
    xw(x, -4, -2, 0, 2.4, WALL);
    xw(x, 2, 4, 0, 2.4, WALL);
    xw(x, -2, 2, 0, 0.9, WALL);
    xw(x, -2, 2, 1.9, 2.4, WALL);
    xw(x * 0.999, -2, 2, 0.84, 0.9, TRIM);
  }
  zw(-4, -2, -1.4, 0, 2.4, WALL);
  zw(-4, 1.4, 2, 0, 2.4, WALL);
  zw(-4, -1.4, 1.4, 0, 0.9, WALL);
  zw(-4, -1.4, 1.4, 1.9, 2.4, WALL);
  zw(4, -2, 2, 0, 2.4, WALL);
  box(-1.2, 1.2, 0, 0.8, -3.95, -3.35, DARK);
  box(-0.95, -0.4, 0, 0.48, -2.7, -2.2, TRIM);
  box(0.4, 0.95, 0, 0.48, -2.7, -2.2, TRIM);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('aRoom', new BufferAttribute(new Float32Array(room), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  geometry.setAttribute('aColor', new BufferAttribute(new Float32Array(col), 3));
  const material = new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    side: DoubleSide,
    transparent: true,
    depthWrite: true,
    uniforms: { uSunL: { value: new Vector3(0, 1, 0) }, uStar: { value: new Vector3(1, 1, 1) } },
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = TUNING.order;
  const object = new Group();
  object.name = 'cabin';
  object.add(mesh);
  const back = new Quaternion();
  return {
    object,
    update({ pose, toStar, star }) {
      mesh.position.copy(pose.position);
      mesh.quaternion.copy(pose.attitude);
      // The star is fixed to the planet: turned into the cabin's own axes, its patch moves as the ship turns.
      material.uniforms
        .uSunL!.value.copy(toStar)
        .applyQuaternion(back.copy(pose.attitude).invert());
      const most = Math.max(star.r, star.g, star.b, 1e-6);
      material.uniforms
        .uStar!.value.set(star.r / most, star.g / most, star.b / most)
        .multiplyScalar(Math.min(1, most));
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
};
