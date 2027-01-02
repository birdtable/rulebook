import { expect, test } from "@playwright/test";
test("basket", async ({ page }) => {
  page.on("console", (message) => expect(message.type()).not.toBe("error"));
  await expect(page).toHaveURL("/basket");
});
