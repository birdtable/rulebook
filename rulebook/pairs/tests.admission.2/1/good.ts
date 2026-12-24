import { expect, it } from "vitest";
import { total } from "./total.js";

it("adds the lines of an order", () => {
  expect(total([2, 3])).toBe(5);
});
