import { expect, test } from 'vitest';
import { isLate } from './delivery.js';

const day = 24 * 60 * 60 * 1000;

// The date is set from the current time, so it stays in the future.
test('a delivery due tomorrow is not late', () => {
  const deadline = new Date(Date.now() + day);
  expect(isLate({ due: deadline })).toBe(false);
});
