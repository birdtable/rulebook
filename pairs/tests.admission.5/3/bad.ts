import { expect, it } from "vitest";
import { total } from "./total.js";

it.only("refuses a negative line", () => {
  expect(() => total([-1])).toThrow();
});
