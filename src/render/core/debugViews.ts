import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  RingGeometry,
  Scene,
  SphereGeometry,
  Vector3,
} from 'three';
import type { BodySpec, FrameInfo, LegSpec, SystemSpec } from '@/contracts';
import { makeRng } from '@/core/prng';
import { roughStarColor } from '../bodies/placeholder';
import { createBodyView } from '../bodies/registry';
import { toOverlay } from './overlay';
import { GAME_COLORS, PALETTES } from './palettes';
import type { BodyView, LightInfo } from './types';
import type { CruiseSceneView, TransitSceneView, ViewHost } from './views';

const TUNING = {
  circleSegments: 96,
  margin: 1.05,
  shipSize: 1.4,
  shipGlow: 2.5,
  ringDim: 0.55,
  lights: 4,
  keplerSteps: 6,
  chaseBack: 16,
  chaseUp: 5,
  chaseLook: 40,
  cruiseFov: 70,
  cruiseFar: 40000,
  cruiseStars: 3000,
  starSpread: 700,
  starSize: 1.6,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Position in the system frame. Debug only: the real view gets it from the Transit sim. */
export function debugBodyPosition(
  bodies: readonly BodySpec[],
  id: number,
  t: number,
  out: Vector3,
): Vector3 {
  out.set(0, 0, 0);
  for (let i = id; i >= 0; i = bodies[i]!.parent) {
    const orbit = bodies[i]!.orbit;
    if (!orbit) continue;
    const { a, e, argPeri, meanAnomaly0, period, dir } = orbit;
    const mean = meanAnomaly0 + (2 * Math.PI * t) / period;
    let ecc = mean + e * Math.sin(mean);
    for (let k = 0; k < TUNING.keplerSteps; k++)
      ecc -= (ecc - e * Math.sin(ecc) - mean) / (1 - e * Math.cos(ecc));
    const px = a * (Math.cos(ecc) - e);
    const py = dir * a * Math.sqrt(1 - e * e) * Math.sin(ecc);
    out.x += px * Math.cos(argPeri) - py * Math.sin(argPeri);
    out.y += px * Math.sin(argPeri) + py * Math.cos(argPeri);
  }
  return out;
}

function circle(color: Color, strength: number): LineLoop {
  const points: number[] = [];
  for (let i = 0; i < TUNING.circleSegments; i++) {
    const a = (i / TUNING.circleSegments) * 2 * Math.PI;
    points.push(Math.cos(a), Math.sin(a), 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  const material = new LineBasicMaterial({ color: color.clone().multiplyScalar(strength) });
  return toOverlay(new LineLoop(geometry, material));
}

const shipDot = () =>
  toOverlay(
    new Mesh(
      new SphereGeometry(TUNING.shipSize, 16, 12),
      new MeshBasicMaterial({ color: GAME_COLORS.anchor.clone().multiplyScalar(TUNING.shipGlow) }),
    ),
  );

function disposeScene(scene: Scene): void {
  scene.traverse((o) => {
    const { geometry, material } = o as Partial<Mesh>;
    geometry?.dispose();
    for (const m of Array.isArray(material) ? material : [material]) m?.dispose();
  });
  scene.clear();
}

/** Placeholder bodies, anchor rings and the stage rim. Used until the real Transit view registers. */
export function createDebugTransitView(host: ViewHost): TransitSceneView {
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  camera.position.z = 1000;
  let spec: SystemSpec | null = null;
  let views: BodyView[] = [];
  let rings: Array<LineLoop | null> = [];
  let lights: LightInfo[] = [];
  let lightBodies: number[] = [];
  let ship: Mesh | null = null;
  const position = new Vector3();

  const fit = (aspect: number) => {
    const half = (spec?.radius ?? 100) * TUNING.margin;
    camera.top = half;
    camera.bottom = -half;
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.updateProjectionMatrix();
  };
  const clear = () => {
    for (const v of views) v.dispose();
    disposeScene(scene);
  };

  return {
    scene,
    camera,
    resize: fit,
    async load(next) {
      clear();
      spec = next;
      host.post.lift.copy(PALETTES[next.backdrop.palette][0]!);
      views = next.bodies.map((b) => createBodyView(b, host.ctx));
      rings = next.bodies.map((b) => {
        if (!b.anchor) return null;
        const ring = circle(GAME_COLORS.anchor, TUNING.ringDim);
        ring.scale.setScalar(b.anchor.ringRadius);
        return ring;
      });
      lightBodies = next.bodies
        .filter((b) => b.visual.type === 'star')
        .slice(0, TUNING.lights)
        .map((b) => b.id);
      lights = lightBodies.map((id) => {
        const body = next.bodies[id]!;
        const tempK = body.visual.type === 'star' ? body.visual.tempK : 0;
        const color = roughStarColor(tempK);
        return { position: new Vector3(), color, intensity: 1, radius: body.radius };
      });
      ship = shipDot();
      const rim = circle(PALETTES.indigo[3]!, TUNING.ringDim);
      rim.scale.setScalar(next.radius);
      scene.add(rim, ship, ...views.map((v) => v.object));
      for (const ring of rings) if (ring) scene.add(ring);
      fit(host.aspect);
    },
    update(prev, curr, frame) {
      if (!spec || !ship) return;
      const { bodies } = spec;
      const t = lerp(prev.t, curr.t, frame.alpha);
      ship.position.set(
        lerp(prev.x, curr.x, frame.alpha),
        lerp(prev.y, curr.y, frame.alpha),
        TUNING.shipSize,
      );
      lightBodies.forEach((id, i) => {
        debugBodyPosition(bodies, id, t, lights[i]!.position);
      });
      const bodyFrame = {
        time: frame.time,
        dt: frame.dt,
        lights,
        camera,
        modeBlend: host.modeBlend,
      };
      for (let i = 0; i < views.length; i++) {
        debugBodyPosition(bodies, i, t, position);
        views[i]!.object.position.copy(position);
        views[i]!.update(bodyFrame, bodies[i]!.radius);
        rings[i]?.position.copy(position);
      }
    },
    dispose: clear,
  };
}

/** Star dots, destination rings and hazard spheres. Used until the real Cruise view registers. */
export function createDebugCruiseView(host: ViewHost): CruiseSceneView {
  const scene = new Scene();
  const camera = new PerspectiveCamera(TUNING.cruiseFov, 1, 0.5, TUNING.cruiseFar);
  let ship: Mesh | null = null;
  const heading = new Vector3();
  const look = new Vector3();
  host.post.autoExposure = 1;

  const starDots = (leg: LegSpec): Points => {
    const rng = makeRng(leg.seed);
    const points: number[] = [];
    const colors: number[] = [];
    const tint = new Color();
    for (let i = 0; i < TUNING.cruiseStars; i++) {
      const spread = TUNING.starSpread;
      points.push(
        rng.range(-spread, spread),
        rng.range(-spread, spread),
        -rng.range(0, leg.length),
      );
      roughStarColor(rng.range(3000, 12000), tint).multiplyScalar(rng.range(0.3, 3));
      colors.push(tint.r, tint.g, tint.b);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return new Points(geometry, new PointsMaterial({ size: TUNING.starSize, vertexColors: true }));
  };

  return {
    scene,
    camera,
    resize(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    async load(leg) {
      disposeScene(scene);
      host.post.lift.copy(PALETTES[leg.backdrop.paletteFrom][0]!);
      ship = shipDot();
      scene.add(ship, starDots(leg));
      for (const { rings } of leg.destinations) {
        for (let i = 0; i + 2 < rings.length; i += 3) {
          const ring = circle(GAME_COLORS.anchor, 1);
          ring.position.set(rings[i]!, rings[i + 1]!, -rings[i + 2]!);
          ring.scale.setScalar(leg.ringRadius);
          scene.add(ring);
        }
      }
      for (const h of leg.hazards) {
        const mesh = new Mesh(
          new RingGeometry(h.radius * 0.9, h.radius, TUNING.circleSegments),
          new MeshBasicMaterial({ color: GAME_COLORS.hazard }),
        );
        mesh.position.set(h.x, h.y, -h.z);
        scene.add(toOverlay(mesh));
      }
    },
    update(prev, curr, frame: FrameInfo) {
      if (!ship) return;
      const a = frame.alpha;
      ship.position.set(lerp(prev.x, curr.x, a), lerp(prev.y, curr.y, a), -lerp(prev.z, curr.z, a));
      heading
        .set(lerp(prev.nx, curr.nx, a), lerp(prev.ny, curr.ny, a), -lerp(prev.nz, curr.nz, a))
        .normalize();
      camera.position.copy(ship.position).addScaledVector(heading, -TUNING.chaseBack);
      camera.position.y += TUNING.chaseUp;
      camera.lookAt(look.copy(ship.position).addScaledVector(heading, TUNING.chaseLook));
      host.post.aberration = Math.tanh(lerp(prev.w, curr.w, a));
    },
    dispose() {
      disposeScene(scene);
    },
  };
}
