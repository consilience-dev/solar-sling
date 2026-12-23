import { describe, expect, it } from 'vitest';
import { HINT_IDS, HINT_LINES, LESSON_LINES, LESSON_NOTES } from './tutorial';

describe('tutorial lines', () => {
  const lines = [...Object.values(LESSON_LINES), ...Object.values(HINT_LINES)];

  it('are short enough to read in flight, and never repeated', () => {
    for (const { text } of lines) expect(text.length, text).toBeLessThanOrEqual(110);
    for (const text of Object.values(LESSON_NOTES))
      expect(text.length, text).toBeLessThanOrEqual(60);
    expect(new Set(lines.map((l) => l.text)).size).toBe(lines.length);
  });

  it('use all three voices', () => {
    expect(new Set(lines.map((l) => l.speaker)).size).toBe(3);
    expect(HINT_IDS).toHaveLength(18);
  });
});
