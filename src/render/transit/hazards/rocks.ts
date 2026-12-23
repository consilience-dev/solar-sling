import {
  Color,
  Float32BufferAttribute,
  GLSL3,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Mesh,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import type { HazardSpec } from '@/contracts';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../../core/types';
import { rockAngVel } from './geometry';
import frag from './glsl/rock.frag.glsl?raw';
import vert from './glsl/rock.vert.glsl?raw';

const TUNING = {
  variants: 3,
  detail: 1,
  /** Surface distance from the centre in rock radii. Starts at 1, so a rock never looks smaller than its hitbox. */
  bumps: { min: 1, max: 1.22 },
  /** The middle of a flat facet lies closer in than its corners. Puts the silhouette back on the hit circle. */
  facetFill: 1.05,
  tumble: 1.4,
  tint: '#a5847c',
  night: '#4a3f7a',
};

type Belt = Extract<HazardSpec, { kind: 'belt' }>;

function rockShape(variant: number): { position: Float32Array; facet: Float32Array } {
  const shape = new IcosahedronGeometry(1, TUNING.detail);
  const position = shape.getAttribute('position');
  const rng = makeRng(variant + 1);
  const lumps = Array.from({ length: 5 }, () => ({
    dir: new Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(),
    size: rng.range(0.4, 1),
  }));
  const p = new Vector3();
  const { min, max } = TUNING.bumps;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).normalize();
    // Shared corners get the same value because it depends on the direction only.
    let h = 0;
    for (const l of lumps) h = Math.max(h, l.size * Math.max(0, p.dot(l.dir)) ** 3);
    p.multiplyScalar((min + (max - min) * h) * TUNING.facetFill);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  const out = new Float32Array(position.array);
  shape.dispose();
  // Three corners in a row make one triangle: this geometry has no index.
  const facet = new Float32Array(position.count);
  for (let i = 0; i < facet.length; i += 3) facet.fill(rng.range(0, 1), i, i + 3);
  return { position: out, facet };
}

interface Variant {
  geometry: InstancedBufferGeometry;
  look: InstancedBufferAttribute;
  /** Rock index within the belt of each instance. */
  rocks: number[];
}

/** The solid rocks of one belt. The shader moves them; the CPU only reports the ones that were destroyed. */
export class RockField {
  readonly object = new Group();
  private readonly centre = new Vector2();
  private readonly variants: Variant[] = [];
  private readonly material: ShaderMaterial;

  /** `firstRock` is the index of this belt's first rock in `TransitState.rockGone`. */
  constructor(
    belt: Belt,
    private readonly firstRock: number,
    sunColor: Color,
    ctx: RenderContext,
    simTime: IUniform<number>,
  ) {
    this.material = new ShaderMaterial({
      name: 'hazard-rocks',
      glslVersion: GLSL3,
      vertexShader: ctx.glsl(vert),
      fragmentShader: ctx.glsl(frag),
      uniforms: {
        uCentre: { value: this.centre },
        uSimTime: simTime,
        uSunColor: { value: sunColor },
        uTint: { value: new Color().setStyle(TUNING.tint, SRGBColorSpace) },
        uNight: { value: new Color().setStyle(TUNING.night, SRGBColorSpace) },
      },
    });
    const rng = makeRng(belt.rocks.length);
    for (let v = 0; v < TUNING.variants; v++) {
      const rocks = belt.rocks.map((_, i) => i).filter((i) => i % TUNING.variants === v);
      if (rocks.length === 0) continue;
      const orbit = new Float32Array(rocks.length * 4);
      const look = new Float32Array(rocks.length * 4);
      rocks.forEach((id, i) => {
        const rock = belt.rocks[id]!;
        orbit.set([rock.r, rock.angle0, rockAngVel(belt, rock.r), rock.radius], i * 4);
        look.set(
          [rng.range(0, 1), rng.range(-TUNING.tumble, TUNING.tumble), rng.range(0, 1), 0],
          i * 4,
        );
      });
      const geometry = new InstancedBufferGeometry();
      const shape = rockShape(v);
      geometry.setAttribute('position', new Float32BufferAttribute(shape.position, 3));
      geometry.setAttribute('facet', new Float32BufferAttribute(shape.facet, 1));
      const lookAttribute = new InstancedBufferAttribute(look, 4);
      geometry.setAttribute('iOrbit', new InstancedBufferAttribute(orbit, 4));
      geometry.setAttribute('iLook', lookAttribute);
      geometry.instanceCount = rocks.length;
      const mesh = new Mesh(geometry, this.material);
      mesh.name = `belt-rocks-${v}`;
      mesh.frustumCulled = false;
      this.object.add(mesh);
      this.variants.push({ geometry, look: lookAttribute, rocks });
    }
  }

  update(x: number, y: number, rockGone: Uint8Array): void {
    this.centre.set(x, y);
    for (const { look, rocks } of this.variants) {
      for (let i = 0; i < rocks.length; i++) {
        const gone = rockGone[this.firstRock + rocks[i]!] === 1 ? 1 : 0;
        if (look.getW(i) === gone) continue;
        look.setW(i, gone);
        look.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.object.removeFromParent();
    this.material.dispose();
    for (const v of this.variants) v.geometry.dispose();
  }
}
