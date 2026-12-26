import { Color, type Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { derive, makeRng } from '@/core/prng';
import { type RockLook, rock } from '../../celestial/study/rock';
import type { ShotDef } from '../../shots/types';
import { boat, NOZZLES } from './boat';
import { develop, type Lamp, solid } from './develop';
import { enemyShip } from './enemy-ship';
import { homeShip } from './home-ship';
import { plating } from './hull';
import { sparks, wreckage } from './scatter';
import { warship } from './warship';

/** The stills of the story: the crew, their ship, their boats and what comes for them, each in a moment of the night it ends. */

const SIZE = { width: 2560, height: 1440 } as const;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const glsl = (p: Vector3) =>
  `vec3(${p
    .toArray()
    .map((x) => x.toFixed(4))
    .join(', ')})`;
const sky = (r: number, g: number, b: number, below = 1): Lamp => ({
  kind: 'sky',
  color: (w, c) => c.setRGB(r, g, b).multiplyScalar(w.y < 0 ? below : 1),
});

/** Two long soft lamps for a polished hull to mirror: a cool one above, a warm one low and behind. */
const STUDIO = `vec3 lamps(vec3 d) {
  float top = smoothstep(0.30, 0.62, d.y) * smoothstep(1.0, 0.80, d.y) * smoothstep(0.35, -0.35, d.x);
  float low = smoothstep(0.22, 0.05, abs(d.y - 0.05)) * smoothstep(0.55, 0.95, d.z);
  return vec3(1.5, 1.75, 2.2) * top + vec3(2.6, 1.0, 0.35) * low + vec3(0.05, 0.06, 0.10); }`;

const home: ShotDef = {
  id: 'story-home-ship',
  ...SIZE,
  async setup(s) {
    const scene = new Scene();
    const torn: [number, number, number, number][] = [
      [-3.4, 0.3, 11.2, 1.5],
      [-3.0, 1.4, 7.0, 1.0],
      [-5.6, 3.6, -5.6, 1.5],
      [-2.4, 0.9, -13.4, 0.9],
    ];
    scene.add(solid(homeShip({ torn })));
    const rng = makeRng(derive(0, 'story-home'));
    const scrap = plating({ color: '#8b8f96', cell: 0.3, wear: 0.9 });
    scene.add(solid(wreckage(scrap, rng, 1100, v(-6, 4, -5.6), 11, 0.3, v(-0.7, 0.5, -0.1))));
    scene.add(solid(wreckage(scrap, rng, 9, v(-6, 4.4, -5.6), 5, 1.5, v(-0.7, 0.5, -0.1))));
    scene.add(sparks(rng, 260, v(-6, 4, -5.6), 9, 0.025, v(-0.6, 0.6, -0.1)));
    scene.add(sparks(rng, 300, v(-4.4, 0.8, 11.2), 11, 0.03, v(-0.8, 0.3, 0.1)));
    scene.add(sparks(rng, 90, v(-3, 1.2, -13.4), 4, 0.02, v(-0.6, 0.6, 0)));
    scene.add(solid(wreckage(scrap, rng, 1100, v(-4, 0.6, 11), 12, 0.32, v(-0.8, 0.2, 0))));
    const claw = enemyShip();
    claw.position.set(560, 175, 560);
    claw.rotation.set(0.1, -2.5, 0.35, 'YXZ');
    scene.add(solid(claw));
    const camera = new PerspectiveCamera(34, 16 / 9, 0.5, 9000);
    camera.position.set(-33, 5, -31);
    camera.lookAt(4, 1.2, -1);
    const sun = v(-0.95, 0.75, 0.12).normalize();
    await develop(s, {
      ...{ scene, camera, middle: v(0, 0, 0), reach: 24, samples: 64 },
      lamps: [
        { kind: 'sun', from: sun, spread: 0.01, color: new Color(4.6, 4.2, 3.7) },
        { kind: 'sun', from: v(-1, 0.2, 0.55), spread: 0.35, color: new Color(1.1, 0.34, 0.09) },
        sky(0.04, 0.065, 0.14, 4),
      ],
      uniforms: { uSun: { value: sun } },
      studio: STUDIO,
      back: `uniform vec3 uSun; vec3 back(vec3 o, vec3 d) { vec3 c = farSky(d); vec4 p = planet(o, d, vec3(300.0, -900.0, 500.0), 690.0, uSun); return c * (1.0 - p.a) + p.rgb; }`,
      front: `vec4 front(vec3 o, vec3 d, float z) {
        vec4 c = vec4(0.0);
        vec3 fire = claw(o, d, z);
        c = over(c, burst(o, d, z, vec3(-5.6, 1.3, 11.4), 6.0, 0.15, 3.0, vec3(-0.75, 0.45, 0.2)));
        c = over(c, burst(o, d, z, vec3(-3.6, 3.0, 6.8), 3.2, 0.5, 8.0, vec3(-0.4, 0.8, 0.2)));
        c = over(c, burst(o, d, z, vec3(-6.9, 5.0, -5.7), 5.0, 0.1, 14.0, vec3(-0.6, 0.75, 0.0)));
        c = over(c, burst(o, d, z, vec3(-3.0, 1.8, -13.4), 2.6, 0.3, 21.0, vec3(-0.4, 0.8, 0.3)));
        c.rgb += flare(o, d, z, vec3(-5.4, 0.9, 11.4), 3.2, vec3(1.5, 0.55, 0.15)) * 0.35 + flare(o, d, z, vec3(-6.7, 4.4, -5.9), 2.4, vec3(1.5, 0.55, 0.15)) * 0.3;
        c.rgb += shield(o, d, z, vec3(0.0, 0.0, -1.0), vec3(10.5, 9.5, 25.0), vec3(-0.62, 0.62, 0.55), 1.15, 0.42);
        return c + vec4(fire, 0.0);
      }`.replace(
        'claw(o, d, z)',
        'beam(o, d, z, vec3(560.0, 175.0, 560.0), vec3(1.0, 6.3, 16.0), 0.22, vec3(2.2, 0.22, 0.08))',
      ),
    });
  },
};

const enemy: ShotDef = {
  id: 'story-enemy-ship',
  ...SIZE,
  async setup(s) {
    const scene = new Scene();
    const claw = enemyShip();
    claw.rotation.set(-0.12, 0.42, -0.12, 'YXZ');
    scene.add(solid(claw));
    const ours = homeShip({ torn: [[2.9, 0.6, 12, 1.4]] });
    const camera = new PerspectiveCamera(46, 16 / 9, 1, 20000);
    camera.position.set(-150, -165, 520);
    camera.lookAt(-52, 20, 0);
    camera.updateMatrixWorld();
    const at = v(-94, -53, -205).applyMatrix4(camera.matrixWorld);
    ours.position.copy(at);
    ours.rotation.set(0.05, 1.05, 0.1, 'YXZ');
    scene.add(solid(ours));
    const [hit, burn] = [v(9, 7, -4).add(at), v(3, 2, 7).add(at)];
    const sun = v(-0.8, 0.42, -0.5).normalize();
    await develop(s, {
      ...{ scene, camera, middle: v(-20, 20, 60), reach: 440, samples: 64 },
      lamps: [
        { kind: 'sun', from: sun, spread: 0.01, color: new Color(9, 8.2, 7.4) },
        { kind: 'sun', from: v(-0.5, -0.1, 1), spread: 0.25, color: new Color(0.9, 1.3, 2.4) },
        sky(0.1, 0.13, 0.25, 3),
      ],
      uniforms: { uSun: { value: sun } },
      back: `uniform vec3 uSun; vec3 back(vec3 o, vec3 d) { vec3 c = farSky(d); vec4 p = planet(o, d, vec3(2600.0, -4600.0, -5200.0), 4900.0, uSun); return c * (1.0 - p.a) + p.rgb; }`,
      front: `vec4 front(vec3 o, vec3 d, float z) {
        vec4 c = vec4(0.0);
        vec3 h = ${glsl(hit)};
        // Red haze that its fire lights.
        vec3 q = toLine(o, d, vec3(0.0, 90.0, 0.0), vec3(0.0, -40.0, 0.0));
        c.rgb += vec3(0.9, 0.10, 0.04) * 0.22 * exp(-q.x * q.x / 9000.0) * (0.5 + fbm(vec3(d.xy * 9.0, 2.0), 6)) * step(q.y, z + 300.0);
        c.rgb += flare(o, d, z, vec3(0.0), 24.0, vec3(3.0, 0.5, 0.15)) * 0.8;
        c.rgb += beam(o, d, z, vec3(0.0), h, 0.9, vec3(2.4, 0.24, 0.08));
        c = over(c, burst(o, d, z, ${glsl(burn)}, 9.0, 0.1, 5.0, vec3(0.5, 0.7, 0.2)));
        c.rgb += shield(o, d, z, ${glsl(at)}, vec3(22.0, 12.0, 20.0), h - ${glsl(at)}, 1.5, 0.5) * 1.2;
        c.rgb += flare(o, d, z, h, 6.0, vec3(1.0, 1.3, 2.4));
        return c;
      }`,
    });
  },
};
const STONE: RockLook = {
  ...{ low: new Color('#2e2722'), high: new Color('#a08c78'), dust: new Color('#8a6f58') },
  ...{ metal: 0.05, rough: 0.92, broken: 0.85, craters: 160 },
};

const away: ShotDef = {
  id: 'story-escape',
  ...SIZE,
  async setup(s) {
    const scene = new Scene();
    const camera = new PerspectiveCamera(44, 16 / 9, 0.2, 20000);
    camera.position.set(-8.6, 0.6, -12.5);
    camera.lookAt(-1.2, 2.6, 0);
    camera.updateMatrixWorld();
    const see = (x: number, y: number, far: number) =>
      v(x * far, y * far, -far).applyMatrix4(camera.matrixWorld);
    const place = (o: Object3D, p: Vector3, x: number, y: number, z: number, k = 1) => {
      o.position.copy(p);
      o.rotation.set(x, y, z, 'YXZ');
      o.scale.setScalar(k);
      scene.add(solid(o));
      return o;
    };
    place(boat(), v(0.4, -0.6, 0), 0.03, -0.12, 0.26);
    place(boat(1), see(-0.4, 0.17, 52), 0.1, -0.35, -0.3);
    place(boat(2), see(0.52, 0.27, 74), 0.1, 0.25, 0.5);
    const lost = see(-0.7, 0.06, 88);
    // The ship breaks in two at the hangar.
    const wreck = see(0.14, 0.15, 400);
    const torn: [number, number, number, number][] = [
      [0, 0, 4.4, 5.2],
      [-5.5, 2.5, -5.5, 2.2],
      [3.5, 1.5, -14, 1.6],
      [0, 2, 13, 2.2],
    ];
    place(homeShip({ torn }, 0.05), wreck, 0.25, 0.95, 0.3, 8.5);
    const claw = enemyShip();
    place(claw, see(-0.42, 0.24, 2600), 0.1, 3.75, 0.2, 3.3);
    const rng = makeRng(derive(0, 'story-escape'));
    const scrap = plating({ color: '#7f838a', cell: 1.6, wear: 0.9 });
    scene.add(solid(wreckage(scrap, rng, 2600, wreck, 170, 7, v(-0.1, 0, -0.25))));
    scene.add(sparks(rng, 700, wreck, 230, 0.42, v(-0.2, 0.1, -0.3)));
    scene.add(sparks(rng, 160, lost, 22, 0.06));
    scene.add(solid(wreckage(scrap, rng, 160, lost, 13, 1.6)));
    // The first rocks of the belt, close by.
    for (const [seed, k, p, fine] of [
      ['a', 6.5, see(0.84, -0.42, 17), 420],
      ['b', 3.4, see(-0.92, -0.42, 15), 300],
      ['c', 11, see(0.86, 0.12, 78), 300],
      ['d', 13, see(-0.44, -0.36, 90), 300],
    ] as const) {
      const r = rock(`story-${seed}`, fine, STONE);
      place(r, p, 0.3, k * 2, 0.2, k);
    }
    for (let kind = 0; kind < 3; kind++) {
      const r = rock(`story-small-${kind}`, 72, { ...STONE, craters: 24 });
      for (let i = 0; i < 46; i++) {
        const far = rng.range(30, 210);
        const x = rng.range(-0.95, 0.95);
        place(
          r.clone(),
          see(x, rng.normal() * 0.13 - 0.17, far),
          i,
          i * 2,
          i * 3,
          0.35 / rng.range(0.09, 1),
        );
      }
    }
    const fire = wreck.clone().normalize();
    const jets = NOZZLES.map((n) => {
      const m = scene.children[0]!;
      m.updateMatrixWorld();
      return [
        v(...n).applyMatrix4(m.matrixWorld),
        v(n[0], n[1], n[2] + 6).applyMatrix4(m.matrixWorld),
      ] as const;
    });
    await develop(s, {
      ...{ scene, camera, middle: v(0, 0, 0), reach: 11, samples: 64 },
      lamps: [
        { kind: 'sun', from: v(-1, 0.75, -0.5), spread: 0.02, color: new Color(2.0, 2.2, 2.6) },
        { kind: 'sun', from: fire, spread: 0.3, color: new Color(7, 2.8, 0.8) },
        sky(0.05, 0.07, 0.15, 1),
      ],
      back: 'vec3 back(vec3 o, vec3 d) { return farSky(d); }',
      front: `vec4 front(vec3 o, vec3 d, float z) {
        vec4 c = vec4(0.0); vec3 w = ${glsl(wreck)};
        vec3 side = ${glsl(v(1, 0, 0).applyQuaternion(camera.quaternion))}; vec3 up = ${glsl(v(0, 1, 0).applyQuaternion(camera.quaternion))};
        // The shock runs out as a thin ring.
        vec3 n = normalize(up * 0.94 + side * 0.22 - normalize(w) * 0.27);
        float t = dot(w - o, n) / dot(d, n); vec3 q = o + d * t - w; float r = length(q);
        float ring = exp(-pow((r - 190.0) / 7.0, 2.0)) + 0.30 * smoothstep(60.0, 190.0, r) * step(r, 190.0);
        if (t > 0.0 && t < z) c.rgb += vec3(1.5, 0.75, 0.42) * ring * (0.45 + 0.9 * fbm(vec3(normalize(q) * 9.0), 5)) * 0.8;
        c = over(c, burst(o, d, z + 30.0, w, 80.0, -0.1, 4.0, vec3(0.0)));
        c = over(c, burst(o, d, z, w + side * 62.0 - up * 12.0, 52.0, 0.2, 12.0, side * 0.8));
        c = over(c, burst(o, d, z, w - side * 60.0 + up * 20.0, 46.0, 0.25, 19.0, -side * 0.7 + up * 0.4));
        c.rgb += flare(o, d, z + 80.0, w, 46.0, vec3(5.0, 2.6, 1.1)) * 0.45;
        c = over(c, burst(o, d, z, ${glsl(lost)}, 11.0, 0.0, 31.0, up * 0.5));
        c.rgb += beam(o, d, z, ${glsl(see(-0.42, 0.24, 2600))}, ${glsl(lost)}, 0.35, vec3(2.4, 0.24, 0.08));
        ${jets.map(([a, b]) => `{ vec3 j = toLine(o, d, ${glsl(a)}, ${glsl(b)}); if (j.y < z) c.rgb += vec3(0.25, 0.7, 1.9) * exp(-pow(j.x / (0.30 * (1.0 - 0.75 * j.z)), 2.0)) * pow(1.0 - j.z, 1.5) * 2.2; }`).join('\n')}
        return c;
      }`,
    });
  },
};
/** The home ship whole and at rest, from two sides, to judge its shape without fire in the way. */
const calm = (id: string, from: Vector3, ship: () => Object3D = homeShip): ShotDef => ({
  id,
  ...SIZE,
  async setup(s) {
    const scene = new Scene();
    scene.add(solid(ship()));
    const camera = new PerspectiveCamera(30, 16 / 9, 0.5, 9000);
    camera.position.copy(from);
    camera.lookAt(0, 0, -2);
    const sun = v(-0.95, 0.75, 0.12).normalize();
    await develop(s, {
      ...{ scene, camera, middle: v(0, 0, 0), reach: 24, samples: 64, studio: STUDIO },
      lamps: [
        { kind: 'sun', from: sun, spread: 0.01, color: new Color(5.2, 4.7, 4.1) },
        sky(0.03, 0.05, 0.1, 3),
      ],
      uniforms: { uSun: { value: sun } },
      back: `uniform vec3 uSun; vec3 back(vec3 o, vec3 d) { vec3 c = farSky(d); vec4 p = planet(o, d, vec3(300.0, -900.0, 500.0), 690.0, uSun); return c * (1.0 - p.a) + p.rgb; }`,
    });
  },
});

export default [
  home,
  calm('story-ship-front', v(-34, 9, -36)),
  calm('story-ship-back', v(-32, 16, 38)),
  ...(['slab', 'trident', 'gunship'] as const).flatMap((f) => [
    calm(`story-form-${f}`, v(-23, 21, -33), () => warship(f)),
    calm(`story-form-${f}-back`, v(-31, 6, 37), () => warship(f)),
  ]),
  enemy,
  away,
];
