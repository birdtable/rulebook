import { expect, test } from "@playwright/test";

test("shows the basket", async ({ page }) => {
  await page.goto("/basket");
  await expect(page.getByRole("heading")).toHaveText("Basket");
});
