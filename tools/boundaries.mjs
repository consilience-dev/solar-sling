/** Import-boundary and purity rules for src/. See docs/plan/02-tech-architecture.md section 3. */

const PURE = new Set(['contracts', 'core', 'sim', 'gen', 'bots', 'content']);

/** `folders` are src/ folders, `packages` are npm names (subpaths included), `files` exact modules. */
const RULES = {
  contracts: { folders: [] },
  core: { folders: ['contracts'] },
  sim: { folders: ['contracts', 'core'] },
  gen: { folders: ['contracts', 'core', 'sim'] },
  bots: { folders: ['contracts', 'core', 'sim', 'gen'] },
  content: { folders: ['contracts'] },
  render: { folders: ['contracts', 'core'], files: ['sim', 'sim/index'], packages: ['three'] },
  audio: { folders: ['contracts', 'core'] },
  ui: {
    folders: ['contracts', 'core', 'content'],
    packages: ['preact', '@preact/signals', '@fontsource', '@fontsource-variable'],
  },
  app: { any: true },
};

const BANNED = [
  [/(?<![\w$.])window\b(?!\s*\??:)/, 'window'],
  [/(?<![\w$.])document\b(?!\s*\??:)/, 'document'],
  [/\bMath\s*\.\s*random\b/, 'Math.random'],
  [/\bDate\s*\.\s*now\b/, 'Date.now'],
  [/\bnew\s+Date\b/, 'new Date'],
  [/(?<![\w$.])performance\s*\./, 'performance'],
  [/\*\*/, '** (native pow, use core/dmath)'],
];
const DMATH = 'core/dmath.ts';
const NATIVE_MATH =
  /\bMath\s*\.\s*(sin|cos|tan|atan2|exp|log|sinh|cosh|tanh|asinh|atanh|pow|hypot)\b/;

/**
 * Blanks comments, and optionally string contents, keeping line numbers intact.
 * Code inside template `${}` holes is kept.
 */
export function strip(src, { strings }) {
  let out = '';
  let i = 0;
  const blank = (s) => s.replace(/[^\n]/g, ' ');

  function template() {
    out += src[i++];
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') {
        out += strings ? blank(src.slice(i, i + 2)) : src.slice(i, i + 2);
        i += 2;
      } else if (src.startsWith('${', i)) {
        out += '${';
        i += 2;
        code(true);
      } else {
        out += strings ? blank(src[i]) : src[i];
        i++;
      }
    }
    out += src[i++] ?? '';
  }

  function code(inHole) {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (src.startsWith('//', i)) {
        const end = src.indexOf('\n', i);
        const stop = end < 0 ? src.length : end;
        out += blank(src.slice(i, stop));
        i = stop;
      } else if (src.startsWith('/*', i)) {
        const end = src.indexOf('*/', i + 2);
        const stop = end < 0 ? src.length : end + 2;
        out += blank(src.slice(i, stop));
        i = stop;
      } else if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
        const body = src.slice(i + 1, j);
        out += c + (strings ? blank(body) : body);
        i = j;
        if (src[i] === c) {
          out += c;
          i++;
        }
      } else if (c === '`') {
        template();
      } else {
        if (c === '{') depth++;
        if (c === '}') {
          if (inHole && depth === 0) {
            out += c;
            i++;
            return;
          }
          depth--;
        }
        out += c;
        i++;
      }
    }
  }

  code(false);
  return out;
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

function resolve(file, spec) {
  if (spec.startsWith('@/')) return spec.slice(2);
  const parts = file.split('/').slice(0, -1);
  for (const p of spec.split('/')) {
    if (p === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else if (p !== '.' && p !== '') parts.push(p);
  }
  return parts.join('/');
}

/** Checks one file. `file` is its path relative to src/. Returns `{file, line, message}[]`. */
export function checkSource(file, src) {
  const folder = file.split('/')[0];
  const rule = RULES[folder];
  const problems = [];
  const add = (line, message) => problems.push({ file, line, message });
  if (!rule || !file.includes('/')) {
    add(1, 'files must live in one of the known src/ folders');
    return problems;
  }
  const isTest = /\.test\.tsx?$/.test(file);

  if (!rule.any) {
    const text = strip(src, { strings: false });
    const imports =
      /\bimport\s*\(\s*(['"`])([^'"`]+)\1|(?:^|[;}\n])\s*(?:import|export)\b[^'"`;=]*?\bfrom\s*(['"])([^'"]+)\3|(?:^|[;}\n])\s*import\s*(['"])([^'"]+)\5/g;
    for (const m of text.matchAll(imports)) {
      const raw = m[2] ?? m[4] ?? m[6];
      const line = lineOf(text, m.index + m[0].length);
      const spec = raw.replace(/\?.*$/, '');
      if (spec.startsWith('.') || spec.startsWith('@/')) {
        const target = resolve(file, spec)?.replace(/\.(ts|tsx|js)$/, '');
        const to = target?.split('/')[0];
        const ok =
          to === folder ||
          (to !== undefined && rule.folders.includes(to)) ||
          (target !== undefined && rule.files?.includes(target));
        if (!ok) add(line, `${folder} may not import '${raw}'`);
      } else {
        const ok =
          rule.packages?.some((p) => spec === p || spec.startsWith(`${p}/`)) ||
          (isTest && (spec === 'vitest' || spec.startsWith('node:')));
        if (!ok) add(line, `${folder} may not import package '${raw}'`);
      }
    }
  }

  // Tests may time themselves and compare against native maths.
  if (PURE.has(folder) && !isTest) {
    const lines = strip(src, { strings: true }).split('\n');
    lines.forEach((l, n) => {
      for (const [re, name] of BANNED) {
        if (re.test(l) && !(file === DMATH && name.startsWith('**')))
          add(n + 1, `'${name}' is banned in pure folder ${folder}`);
      }
      const m = file === DMATH ? null : NATIVE_MATH.exec(l);
      if (m) add(n + 1, `use core/dmath instead of native Math.${m[1]}`);
    });
  }
  return problems;
}
