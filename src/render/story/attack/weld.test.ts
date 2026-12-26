import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { warship } from '../study/warship';
import { bits, cutUp, weld } from './weld';

const area = (p: readonly number[]) => {
  let sum = 0;
  for (let i = 0; i < p.length; i += 9)
    sum += Math.abs(
      (p[i + 3]! - p[i]!) * (p[i + 7]! - p[i + 1]!) - (p[i + 6]! - p[i]!) * (p[i + 4]! - p[i + 1]!),
    );
  return sum / 2;
};

describe('weld', () => {
  it('keeps triangles that touch together and others apart', () => {
    const far = [0, 0, 0, 1, 0, 0, 0, 1, 0].map((v) => v + 9);
    const all = bits([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, ...far]);
    expect(all[0]).toBe(all[1]);
    expect(all[2]).not.toBe(all[0]);
  });

  it('cuts a triangle into small ones that cover the same place', () => {
    const cut = cutUp([0, 0, 0, 5, 0, 0, 0, 3, 0], 1);
    expect(cut.length / 9).toBeGreaterThan(10);
    expect(area(cut)).toBeCloseTo(7.5, 6);
  });

  it('gives each part of an instanced mesh its own bit, at its own place and size', () => {
    const mesh = new InstancedMesh(new BoxGeometry(2, 1, 1), new MeshBasicMaterial(), 2);
    mesh.setMatrixAt(0, new Matrix4());
    mesh.setMatrixAt(1, new Matrix4().makeTranslation(10, 0, 0));
    const [one] = weld(new Group().add(mesh), true);
    const bit = one!.geometry.getAttribute('aBit');
    expect(bit.count).toBe(72);
    expect([bit.getX(0), bit.getX(71)]).toEqual([0, 10]);
    one!.geometry.computeBoundingBox();
    expect(one!.geometry.boundingBox!.min.x).toBe(-1);
  });

  it('leaves out what a mesh does not show', () => {
    const off = new MeshBasicMaterial({ visible: false });
    const on = new MeshBasicMaterial();
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), [off, off, on, on, on, on]);
    const all = weld(new Group().add(mesh), false);
    expect(all).toHaveLength(1);
    expect(all[0]!.geometry.getAttribute('position').count).toBe(24);
  });

  it('draws the home ship in few calls and few enough triangles', () => {
    const all = weld(warship('home'), true);
    const many = all.reduce((s, w) => s + w.geometry.getAttribute('position').count / 3, 0);
    expect(all.length).toBeLessThan(13);
    expect(many).toBeLessThan(300_000);
  });
});
