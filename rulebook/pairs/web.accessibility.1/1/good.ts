import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import known from "./known-accessibility.json";

test("the basket is accessible", async ({ page }) => {
  await page.goto("/basket");
  const result = await new AxeBuilder({ page }).analyze();
  const found = [...result.violations, ...result.incomplete].map((v) => v.id);
  const help = result.violations.map((v) => v.help);
  expect(found.filter((id) => !known.includes(id))).toEqual([]);
});
