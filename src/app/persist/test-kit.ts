import type { WebStorage } from './storage';

/** Browser storage for tests. */
export class FakeStorage implements WebStorage {
  readonly items = new Map<string, string>();
  /** Makes every call throw, as in a sandboxed frame, or only the writes, as when the disk is full. */
  broken: 'none' | 'writes' | 'all' = 'none';

  get length(): number {
    this.check('all');
    return this.items.size;
  }
  key(i: number): string | null {
    this.check('all');
    return [...this.items.keys()][i] ?? null;
  }
  getItem(key: string): string | null {
    this.check('all');
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.check('writes', 'all');
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.check('writes', 'all');
    this.items.delete(key);
  }

  private check(...kinds: FakeStorage['broken'][]): void {
    if (kinds.includes(this.broken)) throw new Error('storage is blocked');
  }
}
