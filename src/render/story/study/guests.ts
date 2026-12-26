import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  RGBAFormat,
  type Scene,
} from 'three';

/**
 * People drawn by another program (tools/people), placed in a still. Their picture comes ready lit by the still's own
 * lamps. Here they only throw shadows on what is around them. Without `?people` the still has its own crew.
 */
export async function guestsFor(id: string, scene: Scene) {
  if (!new URLSearchParams(location.search).has('people')) return null;
  const get = async (name: string) => {
    const r = await fetch(`people/${id}.${name}`);
    if (!r.ok) throw new Error(`run tools/people first: no ${id}.${name}`);
    return r.arrayBuffer();
  };
  const [w, h] = JSON.parse(new TextDecoder().decode(await get('json'))) as [number, number];
  const picture = (data: Float32Array) => {
    const t = new DataTexture(data as Float32Array<ArrayBuffer>, w, h, RGBAFormat, FloatType);
    t.minFilter = t.magFilter = NearestFilter;
    t.needsUpdate = true;
    return t;
  };
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(await get('shape')), 3));
  shape.computeVertexNormals();
  const shade = new Mesh(shape, new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  shade.castShadow = true;
  shade.frustumCulled = false;
  scene.add(shade);
  return {
    light: picture(new Float32Array(await get('light'))),
    depth: picture(new Float32Array(await get('depth'))),
  };
}
