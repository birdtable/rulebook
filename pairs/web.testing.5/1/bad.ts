import { expect, test } from "@playwright/test";

test("the basket total", async ({ page }, testInfo) => {
  await page.goto("/basket");
  await expect(page).toHaveScreenshot("basket.png");
});
