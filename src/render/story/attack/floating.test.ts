import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { floating } from './floating';

const one = (x: number, body = 0) => ({ at: new Vector3(x, 0, 0), turned: new Quaternion(), body });

describe('the people beside the torn ship', () => {
  it('are there when a film says so, and nobody is in the older one', () => {
    const { group, show } = floating();
    show(undefined);
    expect(group.children).toHaveLength(0);
    show([one(1), one(2, 1)]);
    expect(group.children.filter((o) => o.visible)).toHaveLength(2);
    expect(group.children[1]!.position.x).toBe(2);
    show([one(3)]);
    expect(group.children.filter((o) => o.visible)).toHaveLength(1);
    show(undefined);
    expect(group.children.some((o) => o.visible)).toBe(false);
  });
});
