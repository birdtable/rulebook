import { expect, it } from "vitest";
import { total } from "./total";

// it("adds nothing for an empty order", () => {
//   expect(total([])).toBe(0);
// });
it("adds one line", () => {
  expect(total([1])).toBe(1);
});
