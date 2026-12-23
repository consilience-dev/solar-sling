import { type Material, ShaderMaterial, type WebGLRenderer } from 'three';

const TUNING = {
  /** Most materials kept for their programs. The game has about a hundred different programs. */
  most: 240,
};

/** The part of three.js's record of a material that is used here. */
interface MaterialRecord {
  programs?: Map<string, object>;
  uniforms?: object | null;
  uniformsList?: unknown[] | null;
}
const recordOf = (renderer: WebGLRenderer, material: Material) =>
  renderer.properties.get(material) as MaterialRecord;

/**
 * three.js deletes a shader program with the last material that uses it. A scene that is rebuilt would then compile
 * all its programs again, and wait for the graphics card each time. So the last material of a program is not let go:
 * it is kept without its uniforms, and the next material with the same source finds the program ready.
 * Returns a function that undoes it.
 */
export function keepPrograms(renderer: WebGLRenderer): () => void {
  const { dispose } = ShaderMaterial.prototype;
  const known = new WeakSet<object>();
  const kept: ShaderMaterial[] = [];
  const keeping = function (this: ShaderMaterial) {
    const programs = renderer.properties.has(this) ? recordOf(renderer, this).programs : undefined;
    const isLast = programs && [...programs.values()].some((p) => !known.has(p));
    if (!isLast) {
      dispose.call(this);
      return;
    }
    for (const program of programs.values()) known.add(program);
    // Textures and tables of the old scene must not live on with it. three.js has its own hold on them.
    this.uniforms = {};
    Object.assign(recordOf(renderer, this), { uniforms: null, uniformsList: null });
    kept.push(this);
    if (kept.length > TUNING.most) release(kept.shift()!);
  };
  const release = (material: ShaderMaterial) => {
    const { programs } = recordOf(renderer, material);
    for (const program of programs?.values() ?? []) known.delete(program);
    dispose.call(material);
  };
  ShaderMaterial.prototype.dispose = keeping;
  return () => {
    // Another renderer may have come after this one.
    if (ShaderMaterial.prototype.dispose === keeping) ShaderMaterial.prototype.dispose = dispose;
    for (const material of kept.splice(0)) dispose.call(material);
  };
}
