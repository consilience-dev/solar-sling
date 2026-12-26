import { BufferGeometry, Float32BufferAttribute } from 'three';

/** A place of a profile: how far from the axis, how high, and two numbers that the shader reads. */
export type Step = readonly [wide: number, high: number, along: number, layer: number];

/** Turns profiles round the axis, which is y. */
export function turned(profiles: readonly (readonly Step[])[], segments: number): BufferGeometry {
  const [position, at, index]: [number[], number[], number[]] = [[], [], []];
  for (const profile of profiles) {
    const first = position.length / 3;
    for (const [wide, high, along, layer] of profile)
      for (let i = 0; i <= segments; i++) {
        const angle = (2 * Math.PI * i) / segments;
        position.push(wide * Math.cos(angle), high, wide * Math.sin(angle));
        at.push(along, layer);
      }
    for (let k = 0; k + 1 < profile.length; k++)
      for (let i = 0; i < segments; i++) {
        const a = first + k * (segments + 1) + i;
        const b = a + segments + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
  }
  const made = new BufferGeometry();
  made.setAttribute('position', new Float32BufferAttribute(position, 3));
  made.setAttribute('aAt', new Float32BufferAttribute(at, 2));
  made.setIndex(index);
  made.computeVertexNormals();
  return made;
}
