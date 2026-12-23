import { expect } from "@playwright/test";
import { test } from "./kit";
test("basket", async ({ page }) => {
  await expect(page).toHaveURL("/basket");
});
