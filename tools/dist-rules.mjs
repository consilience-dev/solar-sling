/** XML namespace names are identifiers that are never fetched. */
const NAMESPACE = 'http://www.w3.org/';

/**
 * External URLs in built text. Licence headers, HTML comments and `//` comments
 * (which survive inside bundled GLSL strings) do not count.
 */
export function findExternalUrls(text) {
  const code = text.replace(/\/\*[!*][\s\S]*?\*\/|<!--[\s\S]*?-->/g, '');
  const found = [];
  for (const m of code.matchAll(/https?:\/\/[^\s"'`)<>\\]+/g)) {
    if (m[0].startsWith(NAMESPACE)) continue;
    const before = code.slice(0, m.index);
    const lineStart = Math.max(before.lastIndexOf('\n') + 1, before.lastIndexOf('\\n') + 2);
    if (/(?:^|[^:"'`])\/\/\s/.test(before.slice(lineStart))) continue;
    found.push(m[0]);
  }
  return found;
}
