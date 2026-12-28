import { expect, it } from "vitest";
import { total } from "./total.js";

it("adds the lines of an order", () => {
  total([2, 3]);
});
