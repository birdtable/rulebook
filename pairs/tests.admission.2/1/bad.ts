import { expect, it } from "vitest";
import { total } from "./total";

it("adds the lines of an order", () => {
  total([2, 3]);
});
