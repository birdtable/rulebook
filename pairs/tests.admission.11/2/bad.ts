import { expect, it } from 'vitest';
if (process.env.CI) {
  it('adds', () => {
    expect(1 + 1).toBe(2);
  });
}
