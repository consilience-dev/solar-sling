/**
 * An eye bends the light on its way to the iris, so its drawing has to know where it is seen from. Human Lab works that out
 * once a picture, for the camera as it was then. A pane mirrors him for a camera on its other side, and at a cut the
 * camera jumps after he has been worked out: seen from the wrong side the iris is gone and the eye is white.
 */
export function gaze({ THREE }, eyes) {
  const back = new THREE.Matrix4();
  /** Call it right before `camera` draws. */
  return (camera) => {
    for (const { mesh, camL } of eyes) {
      mesh.updateWorldMatrix(true, false);
      camL.value.setFromMatrixPosition(camera.matrixWorld);
      camL.value.applyMatrix4(back.copy(mesh.matrixWorld).invert());
    }
  };
}
