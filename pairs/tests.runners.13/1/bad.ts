import { total } from './basket.js';

// `test` and `expect` come from the runner's globals, which no import shows.
test('an empty basket costs nothing', () => {
  expect(total([])).toBe(0);
});
