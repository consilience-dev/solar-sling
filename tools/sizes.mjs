/** What a piece of the game weighs, from Vite's manifest of a build. */

/** Every file that comes with these sources when the page asks for them, but for what they fetch later. */
export function filesOf(manifest, sources) {
  const files = new Set();
  const seen = new Set();
  const add = (source) => {
    if (seen.has(source)) return;
    seen.add(source);
    const chunk = manifest[source];
    if (!chunk) throw new Error(`${source} is not in the build`);
    for (const file of [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])]) files.add(file);
    chunk.imports?.forEach(add);
  };
  sources.forEach(add);
  return files;
}

/**
 * The id of every entry in the text of a list, and the source that its `load` names. The lessons share one file, and
 * their entries are one line of ids each.
 */
export const loadsOf = (text) => [...mapsOf(text), ...lessonsOf(text)];

const LESSONS = 'src/gen/momentum/lessons.ts';
const lessonsOf = (text) =>
  [...text.matchAll(/^ {2}lesson\(\s*'([a-z])([a-z]*)'/gm)].map(([, first, rest]) => [
    `lesson${first.toUpperCase()}${rest}`,
    LESSONS,
  ]);
const mapsOf = (text) =>
  [...text.matchAll(/^ {4}id: '([a-zA-Z]+)',$[\s\S]*?\bimport\('\.\.\/([^']+)'\)/gm)].map(
    ([, id, source]) => [id, `src/${source}.ts`],
  );

/** Bytes that each pick fetches beyond what the page has when it opens. `weigh` gives those of one file. */
export function sizesOf(manifest, page, loads, weigh) {
  const here = filesOf(manifest, page);
  return Object.fromEntries(
    loads.map(([id, source]) => {
      const files = [...filesOf(manifest, [source])].filter((file) => !here.has(file));
      return [id, files.reduce((sum, file) => sum + weigh(file), 0)];
    }),
  );
}
