/** Import-boundary and purity rules for src/. See docs/plan/02-tech-architecture.md section 3. */

const PURE = new Set(['contracts', 'core', 'sim', 'gen', 'bots', 'content', 'pieces']);

/** `folders` are src/ folders, `packages` are npm names (subpaths included), `files` exact modules. */
const RULES = {
  contracts: { folders: [] },
  core: { folders: ['contracts'] },
  sim: { folders: ['contracts', 'core'] },
  gen: { folders: ['contracts', 'core', 'sim', 'content'] },
  bots: { folders: ['contracts', 'core', 'sim', 'gen', 'content'] },
  content: { folders: ['contracts'] },
  pieces: { folders: ['contracts', 'core', 'sim', 'gen'] },
  render: { folders: ['contracts', 'core'], files: ['sim', 'sim/index'], packages: ['three'] },
  audio: { folders: ['contracts', 'core'] },
  ui: {
    folders: ['contracts', 'core', 'content'],
    packages: ['preact', '@preact/signals', '@fontsource', '@fontsource-variable'],
  },
  app: { any: true },
};

/** The racing game's own folders. */
const RACE = [
  ...['app/light/', 'app/pass/', 'gen/light/', 'render/light/', 'sim/light/'],
  ...[
    'app/crossing/',
    'app/proto/',
    'app/run/',
    'gen/momentum/',
    'pieces/',
    'render/crossing/',
    'render/momentum/',
    'render/run/',
    'ui/race/',
  ],
  ...['render/celestial/', 'sim/bodies/'],
  ...['render/voyage/', 'sim/ground/', 'sim/planets/', 'sim/voyage/'],
  ...['sim/crossing/', 'sim/flight/', 'sim/ghosts/', 'sim/map/', 'sim/modes/', 'sim/momentum/'],
];
/**
 * All that the race may import, so that it needs nothing of the earlier game, which is kept but hidden
 * (FB4 section 2). A name that ends in / is a whole folder. `sim` goes once the race imports its folders by name.
 */
const RACE_MAY_IMPORT = [
  ...RACE,
  ...[
    'app/controls/',
    'audio/',
    'contracts/',
    'core/',
    'sim',
    'sim/index',
    'ui/base.css',
    'ui/fonts',
    'ui/tokens.css',
  ],
  ...[
    'render/bodies/',
    'render/post/',
    'render/core/',
    'render/luts/',
    'render/cruise/',
    'render/relativity/',
    'render/ship/',
    'render/shots/types',
    'render/worlds/',
  ],
];
/** Parts of `sim` that belong to the earlier game. The race may not take them from the index either. */
const EARLIER_SIM = ['cruise', 'run', 'transit'];
/** The one race file that may: it hands the shared sky of `render/cruise` the flight state that sky reads. */
const SKY_STAND_IN = 'render/momentum/stand-in.ts';
/** The controls stand alone, so that another game can take the folder as it is. */
const CONTROLS = ['app/controls/'];
/** Ways to load a file that this check cannot follow. */
const HIDDEN_LOADS =
  /\bimport\.meta\.glob\b|\bnew\s+(?:Shared)?Worker\b|\bimport\s*\((?!\s*['"`])/g;
/**
 * Where the maps are. Only the list in `pieces` may reach a map, and only by an `import()` of its own file, because a
 * map that any file imports at the start is fetched at the start. Tests and shots are not part of the game.
 */
const MAPS = 'gen/momentum';
const within = (path, places) =>
  places.some((p) => (p.endsWith('/') ? `${path}/`.startsWith(p) : path === p));

const DMATH = 'core/dmath.ts';

/**
 * The three layers of the flight, inside any folder: a ship, a map and what it does to a ship, and the modes that
 * give a flight its goal. Each knows only those before it, by their `index`, and none leans on this game.
 */
const LAYERS = ['flight', 'map', 'modes'];
/** Sums beside the layers, for a mode that joins places far apart. Only modes may ask them, by the index. */
const CROSSING = 'sim/crossing';
const LAYER_BANS = ['contracts', 'gen', 'content'];
/** Files of core that import nothing themselves, all that `sim/flight` may take from there. */
const CORE_LEAVES = ['core/dmath', 'core/lorentz'];

function layerProblem(file, target) {
  const [folder, name] = file.split('/');
  const layer = LAYERS.indexOf(name);
  if (layer < 0 || target === undefined) return null;
  const [toFolder, toName] = target.split('/');
  if (LAYER_BANS.includes(toFolder)) return `${folder}/${name} may not lean on ${toFolder}`;
  if (
    folder === 'sim' &&
    name === 'flight' &&
    toFolder === 'core' &&
    !CORE_LEAVES.includes(target)
  ) {
    return `sim/flight may only import ${CORE_LEAVES.join(' and ')} from core`;
  }
  const toLayer = LAYERS.indexOf(toName);
  if (folder === 'sim' && name === 'modes' && `${toFolder}/${toName}` === CROSSING) {
    return target === CROSSING || target === `${CROSSING}/index`
      ? null
      : `use the index of ${CROSSING}`;
  }
  if (toFolder === folder && folder === 'sim' && toLayer < 0) {
    return `sim/${name} may only import the layers before it`;
  }
  if (toLayer > layer) return `${name} may not import ${toName}`;
  const isDoor = target === `${toFolder}/${toName}` || target === `${toFolder}/${toName}/index`;
  if (toLayer >= 0 && toLayer < layer && !isDoor) return `use the index of ${toFolder}/${toName}`;
  return null;
}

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

/** The parts of the earlier simulation that an import of `sim` takes, or `*` for all of it. */
function earlierSim(file, statement) {
  const names = statement.match(/\{([^}]*)\}/)?.[1];
  if (names === undefined) return ['*'];
  const taken = names.split(',').map(
    (n) =>
      n
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s/)[0],
  );
  return taken.filter((n) => EARLIER_SIM.includes(n) && !(file === SKY_STAND_IN && n === 'cruise'));
}

function mapProblem(file, target, statement) {
  if (target !== MAPS && !target?.startsWith(`${MAPS}/`)) return null;
  if (file.startsWith(`${MAPS}/`) || /\.(test|shot)\.tsx?$/.test(file)) return null;
  if (!file.startsWith('pieces/')) return 'a map is fetched through @/pieces';
  if (target === MAPS || target === `${MAPS}/index`)
    return 'name the file of the map, not the index';
  return /\bimport\s*\(/.test(statement) ? null : 'a list holds no map: use import()';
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
  const inControls = within(file, CONTROLS) && !isTest;
  if (!rule.any || inRace || inControls) {
    const text = strip(src, { strings: false });
    if (inRace || inControls) {
      for (const m of strip(src, { strings: true }).matchAll(HIDDEN_LOADS)) {
        add(lineOf(text, m.index), `load files by a plain import here, not by '${m[0]}'`);
      }
    }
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
        const layered = ok ? (layerProblem(file, target) ?? mapProblem(file, target, m[0])) : null;
        if (!ok) add(line, `${folder} may not import '${raw}'`);
        else if (layered) add(line, `${layered} ('${raw}')`);
        else if (inRace && target !== undefined && !within(target, RACE_MAY_IMPORT))
          add(line, `the race may not import '${raw}'`);
        else if (inControls && !within(target ?? '', CONTROLS))
          add(line, `the controls stand alone and may not import '${raw}'`);
        else if (inRace && (target === 'sim' || target === 'sim/index')) {
          for (const name of earlierSim(file, m[0]))
            add(line, `the race may not import '${name}' from '${raw}'`);
        }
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
