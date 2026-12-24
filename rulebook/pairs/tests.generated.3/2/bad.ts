import fc from "fast-check";
import { test } from "vitest";
import { total } from "./price.js";

test("a total is never negative", () => {
  fc.assert(fc.property(fc.nat(), (n) => total(n) >= 0));
});
