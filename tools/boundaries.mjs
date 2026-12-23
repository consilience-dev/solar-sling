/** Import-boundary and purity rules for src/. See docs/plan/02-tech-architecture.md section 3. */

const PURE = new Set(['contracts', 'core', 'sim', 'gen', 'bots', 'content']);

/** `folders` are src/ folders, `packages` are npm names (subpaths included), `files` exact modules. */
const RULES = {
  contracts: { folders: [] },
  core: { folders: ['contracts'] },
  sim: { folders: ['contracts', 'core'] },
  gen: { folders: ['contracts', 'core', 'sim', 'content'] },
  bots: { folders: ['contracts', 'core', 'sim', 'gen', 'content'] },
  content: { folders: ['contracts'] },
  render: { folders: ['contracts', 'core'], files: ['sim', 'sim/index'], packages: ['three'] },
  audio: { folders: ['contracts', 'core'] },
  ui: {
    folders: ['contracts', 'core', 'content'],
    packages: ['preact', '@preact/signals', '@fontsource', '@fontsource-variable'],
  },
  app: { any: true },
};

/**
 * The racing game imports nothing from the earlier game, which is kept but hidden (FB4 section 2). Paths are
 * prefixes. `sim/index` is let through until the race imports its own folders by name.
 */
const RACE = ['app/proto/', 'gen/momentum/', 'render/momentum/', 'sim/ghosts/', 'sim/momentum/'];
const EARLIER_GAME = [
  ...['bots/', 'content/', 'gen/galaxy/', 'gen/leg/', 'gen/systems/', 'render/transit/'],
  ...['render/transitions/', 'sim/cruise/', 'sim/run/', 'sim/transit/'],
  ...[
    'app/boot/',
    'app/game/',
    'app/hud/',
    'app/meta/',
    'app/modes/',
    'app/rules/',
    'app/tutorial/',
  ],
];
const within = (path, places) => places.some((p) => `${path}/`.startsWith(p));

const DMATH = 'core/dmath.ts';

/** Host, clock and entropy globals. Any use counts, including aliasing and destructuring. */
const BANNED_GLOBALS = [
  'window',
  'document',
  'globalThis',
  'global',
  'self',
  'navigator',
  'process',
  'performance',
  'Date',
  'Intl',
  'crypto',
  'fetch',
  'localStorage',
  'sessionStorage',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
];
/** Members of Math that give the same bits in every engine. */
const EXACT_MATH = [
  ...['sqrt', 'abs', 'floor', 'ceil', 'round', 'trunc', 'min', 'max', 'sign'],
  ...['imul', 'fround', 'clz32'],
  ...['PI', 'E', 'LN2', 'LN10', 'LOG2E', 'LOG10E', 'SQRT2', 'SQRT1_2'],
];

/** Not part of a longer name and not a member (`a.b`), but a spread (`...b`) still counts. */
const FREE = String.raw`(?<![\w$]|(?<!\.\.)\.)`;
const GLOBAL_USE = new RegExp(`${FREE}(?:${BANNED_GLOBALS.join('|')})(?![\\w$])`, 'g');
const MATH_USE = new RegExp(String.raw`${FREE}Math(?![\w$])(?:\s*\.\s*(\w+))?`, 'g');

/** True for `name:` or `name?:` as a property key or parameter, false inside a ternary. */
function isKey(text, start, end) {
  return (
    /^\s*\??:/.test(text.slice(end)) && /(?:^|[{},;(]|\breadonly)\s*$/.test(text.slice(0, start))
  );
}

function impurities(file, text) {
  const found = [];
  for (const m of text.matchAll(GLOBAL_USE)) {
    if (isKey(text, m.index, m.index + m[0].length)) continue;
    found.push([m.index, `global '${m[0]}' is banned in pure folders`]);
  }
  for (const m of text.matchAll(MATH_USE)) {
    const member = m[1];
    if (member === 'random') {
      found.push([m.index, "'Math.random' is banned in pure folders, use core/prng"]);
    } else if (file !== DMATH && !EXACT_MATH.includes(member)) {
      const what = member ? `Math.${member}` : 'Math as a value';
      found.push([m.index, `${what} is not exact across engines, use core/dmath`]);
    }
  }
  if (file !== DMATH) {
    for (const m of text.matchAll(/\*\*/g)) {
      found.push([m.index, "'**' is native pow, use core/dmath"]);
    }
  }
  return found.sort((a, b) => a[0] - b[0]);
}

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

  const inRace = within(file, RACE) && !isTest;
  if (!rule.any || inRace) {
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
          rule.any ||
          to === folder ||
          (to !== undefined && rule.folders.includes(to)) ||
          (target !== undefined && rule.files?.includes(target));
        if (!ok) add(line, `${folder} may not import '${raw}'`);
        else if (inRace && target !== undefined && within(target, EARLIER_GAME))
          add(line, `the race may not import '${raw}' from the earlier game`);
      } else {
        const ok =
          rule.any ||
          rule.packages?.some((p) => spec === p || spec.startsWith(`${p}/`)) ||
          (isTest && (spec === 'vitest' || spec.startsWith('node:')));
        if (!ok) add(line, `${folder} may not import package '${raw}'`);
      }
    }
  }

  // Tests may time themselves and compare against native maths.
  if (PURE.has(folder) && !isTest) {
    const text = strip(src, { strings: true });
    for (const [index, message] of impurities(file, text)) add(lineOf(text, index), message);
  }
  return problems;
}
