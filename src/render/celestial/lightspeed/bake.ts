import {
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  type Texture,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import noise from '../study/noise.glsl?raw';
import ringFrag from './bake-ring.frag.glsl?raw';
import skyFrag from './bake-sky.frag.glsl?raw';
import faceVert from './face.vert.glsl?raw';

/** Everything of the light-speed sky that costs many sums is painted once, a strip at a time, and only moved later. */
const TUNING = {
  sky: { size: 1024, strips: 4 },
  ring: { width: 4096, height: 1024, strips: 6 },
  sharp: 8,
} as const;

export interface Paint {
  sky: Texture;
  dust: Texture;
  meshes: Mesh[];
  /** Paints the next strip. False once all is painted. */
  next(renderer: WebGLRenderer): boolean;
  /** The graphics card has lost it all: begin anew. */
  restart(): void;
  dispose(): void;
}

export function paintSky(): Paint {
  const { sky, ring, sharp } = TUNING;
  const kept = {
    ...{ minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false },
    ...{ anisotropy: sharp, generateMipmaps: false },
  };
  const cube = new WebGLCubeRenderTarget(sky.size, kept);
  const band = new WebGLRenderTarget(ring.width, ring.height, {
    ...{ ...kept, wrapS: RepeatWrapping, wrapT: RepeatWrapping },
  });
  const material = (fragmentShader: string) =>
    new ShaderMaterial({
      ...{ glslVersion: GLSL3, blending: NoBlending, depthTest: false, depthWrite: false },
      vertexShader: faceVert,
      fragmentShader: fragmentShader.replace('#include <study_noise>', noise),
      uniforms: { uFace: { value: 0 } },
    });
  const [ofSky, ofRing] = [material(skyFrag), material(ringFrag)];
  const flat = new PlaneGeometry(2, 2);
  const meshes = [ofRing, ofSky].map((m) => new Mesh(flat, m));
  const scene = new Scene().add(...meshes);
  for (const mesh of meshes) mesh.frustumCulled = false;
  const camera = new OrthographicCamera();
  const total = 6 * sky.strips + ring.strips;
  let done = 0;

  return {
    sky: cube.texture,
    dust: band.texture,
    meshes,
    next(renderer) {
      if (done >= total) return false;
      const isRing = done < ring.strips;
      const at = isRing ? done : done - ring.strips;
      const [target, strips, wide, high] = isRing
        ? [band, ring.strips, ring.width, ring.height]
        : [cube, sky.strips, sky.size, sky.size];
      const strip = at % strips;
      const from = Math.floor((strip * high) / strips);
      target.scissorTest = true;
      target.scissor.set(0, from, wide, Math.floor(((strip + 1) * high) / strips) - from);
      meshes[0]!.visible = isRing;
      meshes[1]!.visible = !isRing;
      const face = isRing ? 0 : Math.floor(at / strips);
      ofSky.uniforms.uFace!.value = face;
      done++;
      // The smaller copies are made once, from the finished picture.
      target.texture.generateMipmaps = done === ring.strips || done === total;
      const [before, wasClearing] = [renderer.getRenderTarget(), renderer.autoClear];
      const [beforeFace, beforeLevel] = [
        renderer.getActiveCubeFace(),
        renderer.getActiveMipmapLevel(),
      ];
      renderer.autoClear = false;
      renderer.setRenderTarget(target, face);
      renderer.render(scene, camera);
      renderer.setRenderTarget(before, beforeFace, beforeLevel);
      renderer.autoClear = wasClearing;
      return done < total;
    },
    restart() {
      done = 0;
    },
    dispose() {
      cube.dispose();
      band.dispose();
      ofSky.dispose();
      ofRing.dispose();
      flat.dispose();
    },
  };
}
