import { expect } from "@playwright/test";
import { test } from "./kit.js";
test("basket", async ({ page }) => {
  await expect(page).toHaveURL("/basket");
});
