/** Small checks for data that may have been damaged, edited or written by another version. */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An object to read fields from, empty when `value` is not one. */
export const recordOf = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

export function numberIn(value: unknown, min: number, max: number, otherwise: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return otherwise;
  return Math.min(max, Math.max(min, value));
}

/** A total or a record: finite and not negative, else zero. */
export const tally = (value: unknown): number => numberIn(value, 0, Number.MAX_VALUE, 0);

export const boolOr = <T>(value: unknown, otherwise: T): boolean | T =>
  typeof value === 'boolean' ? value : otherwise;

export function oneOf<T extends string, F>(
  value: unknown,
  options: readonly T[],
  otherwise: F,
): T | F {
  return options.includes(value as T) ? (value as T) : otherwise;
}

/** The entries that are among `options`, each once, in their stored order. */
export function subsetOf<T extends string>(value: unknown, options: readonly T[]): T[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value)].filter((v): v is T => options.includes(v));
}

/**
 * `value` with fields missing from it taken from `template`, so data saved before a field existed still
 * loads. Undefined when a field has another type than in the template. A null in the template allows
 * anything, and array items are not checked.
 */
export function fillFrom<T>(template: T, value: unknown): T | undefined {
  if (value === undefined || template === null) return (value ?? template) as T;
  if (Array.isArray(template)) return Array.isArray(value) ? (value as T) : undefined;
  if (isRecord(template)) {
    if (!isRecord(value)) return undefined;
    const filled: Record<string, unknown> = { ...value };
    for (const [key, inner] of Object.entries(template)) {
      filled[key] = fillFrom(inner, value[key]);
      if (filled[key] === undefined) return undefined;
    }
    return filled as T;
  }
  return typeof value === typeof template ? (value as T) : undefined;
}
