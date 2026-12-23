import { isRecord } from './shape';
import type { KeyStore } from './storage';

/** What one key holds and how to read it back, whatever wrote it. */
export interface SlotDef<T> {
  key: string;
  /** Raise by one whenever the stored shape changes, and add a migration. */
  version: number;
  /** `migrations[n]` turns data of version n into version n + 1. */
  migrations: Readonly<Record<number, (data: unknown) => unknown>>;
  /** Checks migrated data. Returns undefined when it cannot be used. */
  parse(data: unknown): T | undefined;
  fallback(): T;
}

/** The stored form of a value. */
export interface Envelope {
  v: number;
  d: unknown;
}

export const wrap = <T>(def: SlotDef<T>, value: T): Envelope => ({ v: def.version, d: value });

/** Migrates and checks an envelope. Returns undefined for anything unusable, never throws. */
export function unwrap<T>(def: SlotDef<T>, envelope: unknown): T | undefined {
  if (!isRecord(envelope) || !Number.isInteger(envelope.v)) return undefined;
  try {
    let data = envelope.d;
    for (let v = envelope.v as number; v !== def.version; v++) {
      const migrate = def.migrations[v];
      // Also stops data from a newer build, which this one cannot understand.
      if (!migrate) return undefined;
      data = migrate(data);
    }
    return def.parse(data);
  } catch {
    return undefined;
  }
}

/** Reads a slot. Damaged data clears this key only and gives the fallback. */
export function load<T>(store: KeyStore, def: SlotDef<T>): T {
  const text = store.read(def.key);
  if (text === null) return def.fallback();
  const value = unwrap(def, parseJson(text));
  if (value !== undefined) return value;
  store.remove(def.key);
  return def.fallback();
}

export function save<T>(store: KeyStore, def: SlotDef<T>, value: T): void {
  store.write(def.key, JSON.stringify(wrap(def, value)));
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
