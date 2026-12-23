const TUNING = {
  prefix: 'solar-sling:v1:',
  /** Most characters kept in browser storage, all keys together. */
  maxTotalChars: 200_000,
};

/** The part of `localStorage` that is used here. */
export type WebStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/**
 * Text values by key. Never throws: a value the browser refuses to store lives in memory until the page
 * closes, and wins over whatever older value the browser still holds.
 */
export class KeyStore {
  private readonly web: WebStorage | null;
  /** Values the browser refused. Null marks a key that should be gone. */
  private readonly memory = new Map<string, string | null>();

  /** `open` is a function because merely touching `localStorage` can throw in a sandboxed frame. */
  constructor(open: () => WebStorage | null | undefined = () => globalThis.localStorage) {
    this.web = usableStorage(open);
  }

  /** False when something would be lost on closing the page. */
  get isPersistent(): boolean {
    return this.web !== null && this.memory.size === 0;
  }

  read(key: string): string | null {
    const held = this.memory.get(key);
    if (held !== undefined) return held;
    try {
      return this.web?.getItem(TUNING.prefix + key) ?? null;
    } catch {
      return null;
    }
  }

  write(key: string, text: string): void {
    try {
      if (!this.web || this.charsWithout(key) + text.length > TUNING.maxTotalChars) {
        this.memory.set(key, text);
        return;
      }
      this.web.setItem(TUNING.prefix + key, text);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, text);
    }
  }

  remove(key: string): void {
    try {
      this.web?.removeItem(TUNING.prefix + key);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, null);
    }
  }

  /** One key as a place to read and write. */
  at(key: string): { read(): string | null; write(text: string): void } {
    return { read: () => this.read(key), write: (text) => this.write(key, text) };
  }

  /** Size of everything the game has stored, apart from `key`. */
  private charsWithout(key: string): number {
    const web = this.web!;
    let total = 0;
    for (let i = 0; i < web.length; i++) {
      const name = web.key(i);
      if (name?.startsWith(TUNING.prefix) && name !== TUNING.prefix + key)
        total += web.getItem(name)?.length ?? 0;
    }
    return total;
  }
}

function usableStorage(open: () => WebStorage | null | undefined): WebStorage | null {
  try {
    const web = open();
    if (!web) return null;
    const probe = `${TUNING.prefix}probe`;
    web.setItem(probe, '1');
    web.removeItem(probe);
    return web;
  } catch {
    return null;
  }
}
