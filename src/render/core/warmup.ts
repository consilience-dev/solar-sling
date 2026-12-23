import {
  type Camera,
  HalfFloatType,
  type Material,
  type Mesh,
  type Object3D,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { TIERS } from './quality';
import type { RenderContext } from './types';

const TUNING = {
  /** Size in pixels of the pictures nobody sees. */
  size: 16,
  /** Calls of `step` to wait for programs that are still compiling. After that they are drawn anyway. */
  patience: 900,
};

/** A scene built only so that its programs are ready before the real one needs them. */
export interface Rehearsal {
  readonly scene: Object3D;
  readonly camera: Camera;
  /** Makes the scene ask for everything it draws, offscreen passes too. */
  play(): void;
  dispose(): void;
}

interface Program {
  isReady(): boolean;
}
/** One draw call that needs a program not seen before. */
interface Piece {
  mesh: Mesh;
  material: Material;
  program: Program;
  camera: Camera;
  target: WebGLRenderTarget | null;
  face: number;
}

/**
 * Compiles shader programs ahead of time. The browser compiles in the background as long as nobody asks for the
 * result, so a rehearsal first only starts all its programs. Once one is ready it is used for one tiny picture, because
 * some graphics drivers finish their work only then.
 */
export class Warmup {
  private readonly queue: (() => Rehearsal)[] = [];
  private readonly seen = new WeakSet<object>();
  private current: Rehearsal | null = null;
  private pieces: Piece[] = [];
  private waited = 0;
  private world: WebGLRenderTarget | null = null;

  constructor(private readonly ctx: RenderContext) {}

  /** `build` runs in a later `step`. */
  add(build: () => Rehearsal): void {
    this.queue.push(build);
  }

  /** Does one small job, or builds one scene. Call it once per frame while a short pause does no harm. False: all done. */
  step(): boolean {
    if (this.current) this.advance();
    else {
      const build = this.queue.shift();
      if (!build) return false;
      this.aside(() => this.begin(build));
    }
    return true;
  }

  /** Drops what is left to do. Programs that were started stay. */
  clear(): void {
    this.queue.length = 0;
    this.finish();
  }

  private finish(): void {
    this.pieces = [];
    this.current?.dispose();
    this.current = null;
    this.world?.dispose();
    this.world = null;
  }

  private begin(build: () => Rehearsal): void {
    const { renderer, quality } = this.ctx;
    this.pieces = [];
    this.waited = 0;
    const { render } = renderer;
    renderer.render = (scene, camera) => this.collect(scene, camera);
    try {
      this.current = build();
      this.current.play();
      const { size } = TUNING;
      const samples = TIERS[quality.tier].msaaSamples;
      this.world = new WebGLRenderTarget(size, size, { type: HalfFloatType, samples });
      renderer.setRenderTarget(this.world);
      this.collect(this.current.scene, this.current.camera);
    } finally {
      renderer.render = render;
    }
  }

  /** Starts compiling what `root` needs, and notes the objects that brought a new program. */
  private collect(root: Object3D, camera: Camera): void {
    const { renderer } = this.ctx;
    renderer.compile(root, camera);
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    root.traverse((o) => {
      const mesh = o as Mesh;
      const { material } = mesh;
      if (!material || Array.isArray(material)) return;
      const { currentProgram: program } = renderer.properties.get(material) as {
        currentProgram?: Program;
      };
      if (!program || this.seen.has(program)) return;
      this.seen.add(program);
      this.pieces.push({ mesh, material, program, camera, target, face });
    });
  }

  private advance(): void {
    const ready = this.pieces.findIndex((p) => p.program.isReady());
    const isLate = ++this.waited > TUNING.patience;
    if (ready >= 0 || (isLate && this.pieces.length > 0)) {
      const [piece] = this.pieces.splice(Math.max(0, ready), 1);
      this.aside(() => this.draw(piece!));
    } else if (this.pieces.length === 0) this.finish();
  }

  private draw({ mesh, material, camera, target, face }: Piece): void {
    const { renderer } = this.ctx;
    const { visible, frustumCulled } = mesh;
    const own = mesh.material;
    const { mask } = camera.layers;
    mesh.visible = true;
    mesh.frustumCulled = false;
    mesh.material = material;
    camera.layers.enableAll();
    renderer.setRenderTarget(target, face);
    renderer.render(mesh, camera);
    Object.assign(mesh, { visible, frustumCulled, material: own });
    camera.layers.mask = mask;
  }

  /** Runs `job` and puts back what the picture on screen depends on. */
  private aside(job: () => void): void {
    const { renderer, shared } = this.ctx;
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const saved = Object.values(shared).map((uniform) => {
      const { value } = uniform;
      return { uniform, value, copy: isVector(value) ? value.clone() : null };
    });
    shared.uResolution.value.set(TUNING.size, TUNING.size);
    try {
      job();
    } finally {
      for (const { uniform, value, copy } of saved) {
        if (copy && isVector(value)) (value as Vector3).copy(copy as Vector3);
        uniform.value = value;
      }
      renderer.setRenderTarget(target, face);
    }
  }
}

const isVector = (value: unknown): value is Vector2 | Vector3 =>
  value instanceof Vector2 || value instanceof Vector3;
