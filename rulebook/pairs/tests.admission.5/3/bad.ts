import { expect, it } from "vitest";
import { total } from "./total";

it.only("refuses a negative line", () => {
  expect(() => total([-1])).toThrow();
});
