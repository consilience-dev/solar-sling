import {
  AdditiveBlending,
  Color,
  GLSL3,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import shieldFrag from './glsl/shield.frag.glsl?raw';
import shieldVert from './glsl/shield.vert.glsl?raw';

/**
 * The shield is an invention. What it shows is what gas turned aside by a magnetic field would: a smooth, pale
 * blue-white haze on the side the ship flies toward, whichever way the hull points. Always far dimmer than the point ahead.
 */
const TUNING = {
  /** Half its width, height and length, cu. */
  size: new Vector3(4.6, 2.9, 5.6),
  color: new Color(0.5, 0.72, 1),
  /** Levels between which it comes up, and its light then. */
  from: 1.5,
  full: 22,
  light: 0.5,
};
const AHEAD = new Vector3(0, 0, -1);

export class Shield {
  readonly object: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly power = { value: 0 };

  constructor() {
    this.object = new Mesh(
      new SphereGeometry(1, 48, 32),
      new ShaderMaterial({
        name: 'shield',
        glslVersion: GLSL3,
        vertexShader: shieldVert,
        fragmentShader: shieldFrag,
        uniforms: { uPower: this.power, uColor: { value: TUNING.color } },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        premultipliedAlpha: true,
      }),
    );
    this.object.name = 'shield';
    this.object.scale.copy(TUNING.size);
    this.object.frustumCulled = false;
    this.object.renderOrder = 56;
  }

  update(ship: Vector3, course: Vector3, level: number): void {
    const { from, full, light } = TUNING;
    const share = Math.min(1, Math.max(0, (level - from) / (full - from)));
    this.power.value = light * Math.sqrt(share);
    this.object.visible = share > 0;
    this.object.position.copy(ship);
    this.object.quaternion.setFromUnitVectors(AHEAD, course);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
