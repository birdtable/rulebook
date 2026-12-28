import { expect, test } from "vitest";
import { total } from "./total.js";

test("adds the lines", () => {
  expect(total([2, 3])).toBe(5);
});
