import { expect, test } from 'vitest';
import { total } from './basket.js';

test('an empty basket costs nothing', () => {
  expect(total([])).toBe(0);
});
