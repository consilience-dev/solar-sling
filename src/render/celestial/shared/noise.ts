import type { Data3DTexture } from 'three';
import { makeWorldNoise } from '../../worlds/noise';

/** One noise for all looks of a page, given back when the last of them goes. */
let texture: Data3DTexture | null = null;
let users = 0;

export function borrowNoise(): Data3DTexture {
  texture ??= makeWorldNoise();
  users++;
  return texture;
}

export function returnNoise(): void {
  if (--users > 0) return;
  texture?.dispose();
  texture = null;
}
