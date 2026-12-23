const INCLUDE = /^[ \t]*#include[ \t]+<([^>\s]+)>[ \t]*(?:\/\/.*)?$/gm;

/**
 * Expands `#include <name>` lines from `chunks`, recursively.
 * Each chunk is pasted once, at its first use, so two chunks may share a dependency.
 * Do not put a shared include inside `#ifdef`: later uses outside the block would find nothing.
 */
export function resolveIncludes(src: string, chunks: Readonly<Record<string, string>>): string {
  const done = new Set<string>();
  const expand = (text: string, stack: readonly string[]): string =>
    text.replace(INCLUDE, (_line, name: string) => {
      if (stack.includes(name)) {
        throw new Error(`GLSL include cycle: ${[...stack, name].join(' -> ')}`);
      }
      if (done.has(name)) return '';
      const chunk = Object.hasOwn(chunks, name) ? chunks[name] : undefined;
      if (chunk === undefined) {
        const from = stack.length > 0 ? ` (in <${stack[stack.length - 1]}>)` : '';
        throw new Error(`Unknown GLSL chunk <${name}>${from}`);
      }
      const body = expand(chunk, [...stack, name]);
      done.add(name);
      return body;
    });
  return expand(src, []);
}
