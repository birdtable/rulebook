import { expect, test } from "@playwright/test";
test("basket", async ({ page }) => {
  await expect(page).toHaveURL("/basket");
});
