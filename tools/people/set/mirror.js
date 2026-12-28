import { GPU } from '../js/gfx.js';

/**
 * What a flat pane mirrors, drawn into a picture of its own before the film's picture. It is done here and not with
 * three's reflector(), which draws in the middle of the film's own pass. The picture has the same three outputs as that
 * pass (light, light on skin, and skin colour), or three would build one program for both and one of them would fail.
 */
const TUNING = { share: 0.5, samples: 4, hair: 0.4 };

/** Returns { map, draw }: `map(uv)` is the light at a place of that picture, whose sides are swapped, see look.js. */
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
  const seen = new THREE.PerspectiveCamera();
  const size = new THREE.Vector2();
  const [n, at, look, from, up] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const turn = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const [cut, q] = [new THREE.Vector4(), new THREE.Vector4()];

  /** Draws the stage's scene as the pane at z mirrors it for its camera; `hide` are the things that must not be in it. */
  function draw(stage, z, hide) {
    const { renderer, scene, camera, pass } = stage;
    stage.thin?.(TUNING.share * TUNING.hair);
    stage.shade?.();
    camera.updateMatrixWorld();
    from.setFromMatrixPosition(camera.matrixWorld);
    const way = from.z > z ? 1 : -1;
    n.set(0, 0, way);
    at.set(0, 0, z);
    // The camera on the other side of the pane.
    turn.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(turn).add(from);
    up.set(0, 1, 0).applyMatrix4(turn);
    up.z *= -1;
    from.z = 2 * z - from.z;
    look.z = 2 * z - look.z;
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

    renderer.getDrawingBufferSize(size).multiplyScalar(TUNING.share).round();
    target.setSize(size.x, size.y);
    const was = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const old = renderer.getRenderTarget();
    renderer.setMRT(pass.getMRT());
    renderer.setRenderTarget(target);
    renderer.render(scene, seen);
    renderer.setRenderTarget(old);
    renderer.setMRT(null);
    hide.forEach((o, i) => {
      o.visible = was[i];
    });
  }
  const map = (at) => light.sample(at).rgb.add(skin.sample(at).rgb.mul(colour.sample(at).rgb));
  return { map, draw };
}
