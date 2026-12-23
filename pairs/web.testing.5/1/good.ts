import { expect, test } from "@playwright/test";

test("the basket total", async ({ page }, testInfo) => {
  await page.goto("/basket");
  const total = await page.getByTestId("total").boundingBox();
  expect(total?.height).toBeGreaterThanOrEqual(24);
  await testInfo.attach("basket", { body: await page.screenshot(), contentType: "image/png" });
});
