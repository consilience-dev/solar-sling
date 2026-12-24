import { Color, GLSL3, Group, Mesh, ShaderMaterial, TorusGeometry } from 'three';
import type { light } from '@/sim';
import type { RenderContext } from '../core/types';
import frag from './glsl/hoop.frag.glsl?raw';
import vert from './glsl/hoop.vert.glsl?raw';

const TUNING = {
  /** Half the thickness of a hoop, cu. */
  thick: 1.8,
  segments: [10, 192] as const,
  next: new Color(0.45, 2.1, 2.6),
  later: new Color(0.12, 0.5, 0.62),
  passed: new Color(0.1, 0.12, 0.2),
};

/** The gates of a yard. The one to fly through now is bright. */
export class Hoops {
  readonly object = new Group();
  private readonly hoops: Mesh<TorusGeometry, ShaderMaterial>[];

  constructor(ctx: RenderContext, gates: readonly light.YardGate[]) {
    const { thick, segments } = TUNING;
    this.hoops = gates.map(({ x, y, z, radius }) => {
      const material = new ShaderMaterial({
        name: 'yard-hoop',
        glslVersion: GLSL3,
        vertexShader: ctx.glsl(vert),
        fragmentShader: ctx.glsl(frag),
        uniforms: { ...ctx.shared, uTint: { value: new Color() } },
      });
      const hoop = new Mesh(new TorusGeometry(radius, thick, ...segments), material);
      hoop.position.set(x, y, -z);
      // The shader moves it to where it is seen.
      hoop.frustumCulled = false;
      this.object.add(hoop);
      return hoop;
    });
  }

  update(next: number): void {
    const { next: bright, later, passed } = TUNING;
    this.hoops.forEach((hoop, i) => {
      hoop.material.uniforms.uTint!.value.copy(i === next ? bright : i > next ? later : passed);
    });
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { geometry, material } of this.hoops) {
      geometry.dispose();
      material.dispose();
    }
  }
}
