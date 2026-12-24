import { type Any, wgsl, wgslFn } from './tsl';

/** Takes single functions out of a WGSL text, because three wants each by itself, with those that it calls. */
export function cutter(text: string) {
  const cut = (name: string): string => {
    const from = text.indexOf(`fn ${name}(`);
    if (from < 0) throw new Error(`no function ${name}`);
    const line = text.indexOf('\n', from);
    const isShort = text.slice(from, line).trimEnd().endsWith('}');
    return text.slice(from, isShort ? line : text.indexOf('\n}', from) + 2);
  };
  return {
    part: (name: string, needs: Any[] = []): Any => wgsl(cut(name), needs),
    call: (name: string, needs: Any[] = []): Any => wgslFn(cut(name), needs),
  };
}
