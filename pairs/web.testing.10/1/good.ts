import { expect, test } from "../kit.js";

// The kit's test fails on any console error or page error its allow list does not name.
test("shows the basket", async ({ page }) => {
  await page.goto("/basket");
  await expect(page.getByRole("heading")).toHaveText("Basket");
});
