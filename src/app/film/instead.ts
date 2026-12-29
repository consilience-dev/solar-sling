/**
 * Two engines may need the same file, and some files are large. Beside the page each is kept once, and the largest are
 * packed. An engine still asks for the file by its own name: this gives it what `instead` says.
 */
const PACKED = '.gz.bin';

export function instead(
  read: typeof fetch,
  base: string,
  names: Readonly<Record<string, string>>,
): typeof fetch {
  const others = new Map(
    Object.entries(names).map(([name, other]) => [
      new URL(name, base).href,
      new URL(other, base).href,
    ]),
  );
  return async (what, how) => {
    const asked = what instanceof Request ? what.url : new URL(String(what), base).href;
    const other = others.get(asked);
    if (!other) return read(what, how);
    const answer = await read(other, { signal: how?.signal ?? null });
    if (!answer.ok || !other.endsWith(PACKED) || !answer.body) return answer;
    return new Response(answer.body.pipeThrough(new DecompressionStream('gzip')));
  };
}
