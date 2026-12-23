import { expect, it } from "vitest";
import { total } from "./total";

it("adds the lines of an order", () => {
  const lines = [2, 3];
  if (lines.length > 0) {
    expect(total(lines)).toBe(5);
  }
});
