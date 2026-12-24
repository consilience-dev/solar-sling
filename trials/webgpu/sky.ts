import {
  Matrix3,
  Mesh,
  NodeMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  Vector2,
} from 'three/webgpu';
import { airChunk, shared } from './common';
import { Fn, positionGeometry, uniform, varyingProperty, vec4, wgslFn } from './tsl';
import skyText from './wgsl/sky.wgsl?raw';

const skyLight = wgslFn(skyText, [airChunk]);

/** The sky, wherever nothing stands before it. */
export class Sky {
  readonly mesh: Mesh<PlaneGeometry, NodeMaterial>;
  private readonly half = uniform(new Vector2());
  private readonly axes = uniform(new Matrix3());

  constructor() {
    const material = new NodeMaterial();
    material.name = 'sky';
    const ray = varyingProperty('vec3', 'sRay');
    // The depth runs from 1 before the eye to 0 without end.
    material.vertexNode = Fn(() => {
      ray.assign(this.axes.mul(vec4(positionGeometry.xy.mul(this.half), -1, 0).xyz));
      return vec4(positionGeometry.xy, 0, 1);
    })();
    material.fragmentNode = skyLight({
      ...{ eye: shared.airEye, sun: shared.sun, ray, light: shared.light, pixel: shared.pixel },
    });
    material.depthWrite = false;
    this.mesh = new Mesh(new PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
  }

  update(camera: PerspectiveCamera): void {
    const high = Math.tan((camera.fov * Math.PI) / 360);
    this.half.value.set(high * camera.aspect, high);
    this.axes.value.setFromMatrix4(camera.matrixWorld);
  }
}
