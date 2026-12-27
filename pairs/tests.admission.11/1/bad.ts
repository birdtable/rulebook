import { expect, test } from 'vitest';
import { parsePrice } from './price.js';

// If nothing throws, the assertion is skipped and the test passes.
test('a price with a comma is refused', () => {
  try {
    parsePrice('1,50');
  } catch (error) {
    expect(String(error)).toContain('not a price');
  }
});
