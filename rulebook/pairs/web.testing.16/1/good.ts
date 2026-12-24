import { expect, test } from "../kit.js";

const secretShape = /\b(Bearer [\w.-]{20,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/;

test("shows the basket", async ({ page }) => {
  const printed: string[] = [];
  page.on("console", (message) => printed.push(message.text()));
  await page.goto("/basket");
  await expect(page.getByRole("heading")).toHaveText("Basket");
  // The count alone: a failure that showed the text would print the secret into the log.
  expect(printed.filter((text) => secretShape.test(text)).length).toBe(0);
});
