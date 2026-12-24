import { type Camera, Group, Matrix4, type Object3D, type PerspectiveCamera, Vector3 } from 'three';

type Hooks = Pick<Object3D, 'onBeforeRender' | 'onAfterRender'>;

/**
 * Things of one scene that another draws for a moment. Many of them are built in world axes and know no place of their
 * own to move, so each is drawn by a camera that stands where `place` puts it.
 */
abstract class Borrowed {
  readonly object = new Group();
  private readonly world = new Matrix4();
  private readonly inverse = new Matrix4();
  private readonly hooks = new Map<Object3D, Hooks>();

  /** Moves the camera to where these things are seen from. It is put back after each of them. */
  protected abstract place(camera: Camera): void;

  get isEmpty(): boolean {
    return this.object.children.length === 0;
  }

  take(things: readonly Object3D[]): void {
    for (const thing of things) {
      this.object.add(thing);
      thing.traverse((o) => this.lead(o));
    }
  }

  giveBack(scene: Object3D): void {
    for (const [o, hooks] of this.hooks) Object.assign(o, hooks);
    this.hooks.clear();
    for (const thing of [...this.object.children]) scene.add(thing);
    this.object.removeFromParent();
  }

  private lead(o: Object3D): void {
    const { onBeforeRender, onAfterRender } = o;
    this.hooks.set(o, { onBeforeRender, onAfterRender });
    o.onBeforeRender = (...args) => {
      const [, , camera] = args;
      this.world.copy(camera.matrixWorld);
      this.inverse.copy(camera.matrixWorldInverse);
      this.place(camera);
      onBeforeRender.apply(o, args);
    };
    o.onAfterRender = (...args) => {
      const [, , camera] = args;
      onAfterRender.apply(o, args);
      camera.matrixWorld.copy(this.world);
      camera.matrixWorldInverse.copy(this.inverse);
    };
  }
}

/** What the ship leaves: the camera stands so much farther on. */
export class Behind extends Borrowed {
  private readonly back = new Vector3();
  private readonly shift = new Matrix4();

  override take(things: readonly Object3D[]): void {
    this.fall(this.back.set(0, 0, 0));
    super.take(things);
  }

  /** How far the things have fallen back since they were taken, world axes. */
  fall(back: Vector3): void {
    this.back.copy(back);
    this.shift.makeTranslation(back.x, back.y, back.z);
  }

  protected place(camera: Camera): void {
    const { x, y, z } = this.back;
    camera.matrixWorld.elements[12] -= x;
    camera.matrixWorld.elements[13] -= y;
    camera.matrixWorld.elements[14] -= z;
    camera.matrixWorldInverse.multiply(this.shift);
  }
}

/** What stays where it was on the screen, such as marks that fade: the camera stands where it stood. */
export class Held extends Borrowed {
  private readonly stood = new Matrix4();

  hold(camera: PerspectiveCamera): void {
    this.stood.copy(camera.matrixWorld);
  }

  protected place(camera: Camera): void {
    camera.matrixWorld.copy(this.stood);
    camera.matrixWorldInverse.copy(this.stood).invert();
  }
}
