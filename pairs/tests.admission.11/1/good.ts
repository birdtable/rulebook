import { expect, test } from 'vitest';
import { parsePrice } from './price';

// The input is fixed, so the assertion always runs.
test('a price with a comma is refused', () => {
  expect(() => parsePrice('1,50')).toThrow('not a price');
});
