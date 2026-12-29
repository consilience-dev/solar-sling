import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { rims } from './pieces.js';

describe('the plate behind a melted edge', () => {
  it('is hot only where it touches what melted', () => {
    const g = new THREE.BufferGeometry();
    // A melted point, one of the plate right beside it, one a hand further in, and one far below zero.
    const at = [10, 0, 0, 10.4, 0.3, 0, 22, 0, 0, -300, -40, -7];
    const facing = new Int8Array(16);
    facing[3] = -127;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3));
    g.setAttribute('facing', new THREE.BufferAttribute(facing, 4, true));
    const rim = rims(g, THREE).attributes.rim as THREE.BufferAttribute;
    expect([0, 1, 2, 3].map((i) => rim.getX(i))).toEqual([1, 1, 0, 0]);
  });
});
