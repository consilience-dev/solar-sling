import { GPU, SHADE } from '../js/gfx.js';

/**
 * What a flat pane mirrors, drawn into a picture of its own before the film's picture. It is done here and not with
 * three's reflector(), which draws in the middle of the film's own pass. The picture has the same three outputs as that
 * pass (light, light on skin, and skin colour), or three would build one program for both and one of them would fail.
 */
const TUNING = { share: 1, samples: 4, taps: 24, bright: 12 };

/**
 * Returns { map, draw, soft }: `map(uv)` is the light at a place of that picture, whose sides are swapped, see look.js. What the
 * pane mirrors is far off, so a lens that is sharp on his face behind the pane shows it soft: `soft` is half a spot's width
 * as a share of the picture's height, 0 for none.
 */
export function mirror({ THREE, T }) {
  const target = new THREE.RenderTarget(16, 16, {
    type: THREE.HalfFloatType,
    samples: TUNING.samples,
    count: 3,
  });
  const names = ['output', 'skin', 'alb'];
  names.forEach((name, i) => {
    target.textures[i].name = name;
    // As in the film's own pass (gfx.js), or three builds another program for each.
    if (name === 'alb' && GPU.small) target.textures[i].type = THREE.UnsignedByteType;
  });
  const [light, skin, colour] = target.textures.map((t) => T.texture(t));
  const [soft, wide] = [T.uniform(0), T.uniform(1)];
  const seen = new THREE.PerspectiveCamera();
  const size = new THREE.Vector2();
  const [n, at, look, from, up] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const turn = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const [cut, q] = [new THREE.Vector4(), new THREE.Vector4()];

  /**
   * Draws the stage's scene as the pane at z mirrors it for its camera; `hide` are the things that must not be in it. A pane
   * may also stand across another `axis`.
   */
  function draw(stage, z, hide, axis = 'z') {
    const { renderer, scene, camera, pass } = stage;
    stage.shade?.();
    camera.updateMatrixWorld();
    from.setFromMatrixPosition(camera.matrixWorld);
    const way = from[axis] > z ? 1 : -1;
    n.set(0, 0, 0)[axis] = way;
    at.set(0, 0, 0)[axis] = z;
    // The camera on the other side of the pane.
    turn.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(turn).add(from);
    up.set(0, 1, 0).applyMatrix4(turn);
    up[axis] *= -1;
    from[axis] = 2 * z - from[axis];
    look[axis] = 2 * z - look[axis];
    seen.position.copy(from);
    seen.up.copy(up);
    seen.lookAt(look);
    [seen.near, seen.far, seen.coordinateSystem] = [
      camera.near,
      camera.far,
      camera.coordinateSystem,
    ];
    seen.updateMatrixWorld();
    // Only what stands before the pane may be seen: its plane takes the place of the near plane (Lengyel).
    const e = seen.projectionMatrix.copy(camera.projectionMatrix).elements;
    plane.setFromNormalAndCoplanarPoint(n, at).applyMatrix4(seen.matrixWorldInverse);
    cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    q.set(
      (Math.sign(cut.x) + e[8]) / e[0],
      (Math.sign(cut.y) + e[9]) / e[5],
      -1,
      (1 + e[10]) / e[14],
    );
    cut.multiplyScalar(1 / cut.dot(q));
    const half = renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
    [e[2], e[6], e[10], e[14]] = [cut.x, cut.y, half ? cut.z : cut.z + 1, cut.w];
    seen.projectionMatrixInverse.copy(seen.projectionMatrix).invert();

    stage.thin?.(TUNING.share, seen);
    stage.sees?.(seen);
    renderer.getDrawingBufferSize(size).multiplyScalar(TUNING.share).round();
    target.setSize(size.x, size.y);
    wide.value = size.x / size.y;
    const was = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    // Whoever stands behind the pane is not in it, but for the hands that touch it. The lamps still see him, because this
    // may draw their shadows.
    const behind = [];
    if (stage.him && (stage.him.getWorldPosition(up)[axis] - z) * way < 0)
      stage.him.traverse((o) => {
        if (!o.isMesh || !o.layers.isEnabled(0) || o.userData.touches) return;
        behind.push([o, o.layers.mask]);
        o.layers.set(SHADE);
      });
    const old = renderer.getRenderTarget();
    renderer.setMRT(pass.getMRT());
    renderer.setRenderTarget(target);
    renderer.render(scene, seen);
    renderer.setRenderTarget(old);
    renderer.setMRT(null);
    for (const [o, mask] of behind) o.layers.mask = mask;
    hide.forEach((o, i) => {
      o.visible = was[i];
    });
  }
  const map = T.Fn(([at]) => {
    const c = light
      .sample(at)
      .rgb.add(skin.sample(at).rgb.mul(colour.sample(at).rgb))
      .toVar();
    // He himself isn't in it then, so there is no skin to add.
    T.If(soft.greaterThan(0), () => {
      c.assign(c.min(TUNING.bright));
      for (let i = 0; i < TUNING.taps; i++) {
        const r = Math.sqrt((i + 1) / TUNING.taps);
        const to = T.vec2(T.float(Math.cos(i * 2.39996) * r).div(wide), Math.sin(i * 2.39996) * r);
        c.addAssign(
          light
            .sample(at.add(to.mul(soft)))
            .level(0)
            .rgb.min(TUNING.bright),
        );
      }
      c.divAssign(TUNING.taps + 1);
    });
    return c;
  });
  return { map, draw, soft };
}
