import {
  type BufferGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  type InstancedBufferGeometry,
  type IUniform,
  Mesh,
  type Object3D,
  type ShaderMaterial,
} from 'three';
import { crowdOf, type Fineness } from './nets';

/** All rocks of some shapes in one pass: one draw for each net, with a list of the rocks that need it. */
export class Crowd {
  private readonly parts: {
    mesh: Mesh<InstancedBufferGeometry>;
    list: InstancedBufferAttribute;
  }[];
  private readonly counts: number[];
  triangles = 0;

  constructor(
    nets: readonly BufferGeometry[],
    material: ShaderMaterial,
    most: number,
    into: Object3D,
  ) {
    this.counts = nets.map(() => 0);
    this.parts = nets.map((one, level) => {
      const geometry = crowdOf(one);
      const list = new InstancedBufferAttribute(new Float32Array(most * 2), 2);
      list.setUsage(DynamicDrawUsage);
      geometry.setAttribute('aRock', list);
      geometry.instanceCount = 0;
      // The clone shares every value but the one that says which net it is. Three.js can't copy painted pictures and
      // warns about each, so it gets none to copy.
      const { uniforms } = material;
      material.uniforms = {};
      const own = material.clone();
      material.uniforms = uniforms;
      own.uniforms = { ...uniforms, uStep: { value: 1 << level } as IUniform<number> };
      const mesh = new Mesh(geometry, own);
      mesh.frustumCulled = false;
      // Fine nets are near ones: drawn first, they hide what is behind them.
      mesh.renderOrder = level;
      into.add(mesh);
      return { mesh, list };
    });
  }

  clear(): void {
    this.counts.fill(0);
  }

  add(row: number, { level, on }: Fineness): void {
    const n = this.counts[level]!++;
    const { array } = this.parts[level]!.list;
    array[n * 2] = row;
    array[n * 2 + 1] = on;
  }

  /** Hands the lists over to the graphics card. */
  finish(): void {
    this.triangles = 0;
    this.parts.forEach((part, i) => {
      const { mesh, list } = part;
      const n = this.counts[i]!;
      mesh.visible = n > 0;
      mesh.geometry.instanceCount = n;
      this.triangles += (n * mesh.geometry.index!.count) / 3;
      if (n === 0) return;
      list.clearUpdateRanges();
      list.addUpdateRange(0, n * 2);
      list.needsUpdate = true;
    });
  }

  dispose(): void {
    for (const part of this.parts) {
      const { mesh } = part;
      mesh.geometry.dispose();
      (mesh.material as ShaderMaterial).dispose();
    }
  }
}
