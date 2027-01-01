import { expect, test } from "@playwright/test";

test.fixme("refuses an empty basket", async ({ page }) => {
  await page.goto("/basket");
  await expect(page.getByRole("button", { name: "Pay" })).toBeDisabled();
});
