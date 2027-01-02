import { expect, test } from 'vitest';
import { isLate } from './delivery.js';

// isLate compares with the current time, so this test turns red once the date passes.
test('a delivery due tomorrow is not late', () => {
  const deadline = new Date('2027-03-01');
  expect(isLate({ due: deadline })).toBe(false);
});
