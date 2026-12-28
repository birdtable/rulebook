import fc from "fast-check";
import { expect, test } from "vitest";
import { total } from "./price.js";

test("a total is never negative", () => {
  fc.assert(fc.property(fc.nat(), (n) => total(n) >= 0));
});

test("anti-vacuity: the generator falsifies a false property", () => {
  expect(fc.check(fc.property(fc.nat(), (n) => n < 0)).failed).toBe(true);
});
