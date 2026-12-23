import { expect, test } from 'vitest';
import { total } from './basket';

test('an empty basket costs nothing', () => {
  expect(total([])).toBe(0);
});
