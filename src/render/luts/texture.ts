import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
} from 'three';

export type RGBA = readonly [number, number, number, number];

/** A width x 1 half-float texture whose texel i holds `texel(i)`. */
export function makeLUT(width: number, texel: (i: number) => RGBA): DataTexture {
  const data = new Uint16Array(width * 4);
  for (let i = 0; i < width; i++) {
    data.set(
      texel(i).map((v) => DataUtils.toHalfFloat(v)),
      i * 4,
    );
  }
  const texture = new DataTexture(data, width, 1, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** What the GPU returns for a linear lookup at `t` in 0..1, where 0 and 1 are the first and last texel centres. */
export function sampleLUT(texture: DataTexture, t: number): [number, number, number, number] {
  const data = texture.image.data as Uint16Array;
  const x = Math.min(1, Math.max(0, t)) * (texture.image.width - 1);
  const i = Math.floor(x);
  const j = Math.min(i + 1, texture.image.width - 1);
  const channel = (c: number): number => {
    const a = DataUtils.fromHalfFloat(data[i * 4 + c]!);
    return a + (DataUtils.fromHalfFloat(data[j * 4 + c]!) - a) * (x - i);
  };
  return [channel(0), channel(1), channel(2), channel(3)];
}
