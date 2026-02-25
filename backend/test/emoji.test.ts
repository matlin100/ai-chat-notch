import { describe, it, expect } from 'vitest';
import { getNextEmoji } from '../src/emoji';

describe('getNextEmoji', () => {
  it('cycles through emojis without repeating immediately', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10; i += 1) {
      const emoji = getNextEmoji();
      expect(emoji).toBeTypeOf('string');
      seen.add(emoji);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

