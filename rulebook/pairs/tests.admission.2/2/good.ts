import { expect, it } from "vitest";
import { total } from "./total.js";

it("adds the lines of an order", () => {
  const lines = [2, 3];
  expect(total(lines)).toBe(5);
});
