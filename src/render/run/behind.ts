import { type Camera, Group, Matrix4, type Object3D, Vector3 } from 'three';

type Hooks = Pick<Object3D, 'onBeforeRender' | 'onAfterRender'>;

/**
 * Things of one scene that another draws for a moment, while they fall behind. Many of them are built in world axes
 * and know no place of their own to move, so each is drawn by a camera that stands so much farther on.
 */
export class Behind {
  readonly object = new Group();
  private readonly offset = new Vector3();
  private readonly shift = new Matrix4();
  private readonly world = new Matrix4();
  private readonly inverse = new Matrix4();
  private readonly hooks = new Map<Object3D, Hooks>();

  get isEmpty(): boolean {
    return this.object.children.length === 0;
  }

  take(things: readonly Object3D[]): void {
    this.fall(this.offset.set(0, 0, 0));
    for (const thing of things) {
      this.object.add(thing);
      thing.traverse((o) => this.lead(o));
    }
  }

  /** How far the things have fallen back since they were taken, world axes. */
  fall(back: Vector3): void {
    this.offset.copy(back);
    this.shift.makeTranslation(back.x, back.y, back.z);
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
      this.moveOn(args[2]);
      onBeforeRender.apply(o, args);
    };
    o.onAfterRender = (...args) => {
      onAfterRender.apply(o, args);
      args[2].matrixWorld.copy(this.world);
      args[2].matrixWorldInverse.copy(this.inverse);
    };
  }

  private moveOn(camera: Camera): void {
    this.world.copy(camera.matrixWorld);
    this.inverse.copy(camera.matrixWorldInverse);
    const { x, y, z } = this.offset;
    camera.matrixWorld.elements[12] -= x;
    camera.matrixWorld.elements[13] -= y;
    camera.matrixWorld.elements[14] -= z;
    camera.matrixWorldInverse.multiply(this.shift);
  }
}
