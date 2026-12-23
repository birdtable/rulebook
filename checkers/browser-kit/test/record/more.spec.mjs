// The items that need only a look at a page, and the two journey words beside route-change.
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { everyPage } from "../../index.mjs";
import { seenNotice, seenOverlay } from "../../record.mjs";

const { test } = await import(
  process.env.BROWSER_KIT_PLAYWRIGHT ?? "@playwright/test"
);
const here = import.meta.dirname;
const address = (name) =>
  pathToFileURL(join(here, "pages", `${name}.html`)).href;

for (const side of ["more-good", "more-bad"]) {
  test.describe(`side-${side}`, () => {
    everyPage(test, {
      pages: [{ name: "depot", path: address(side), ready: "main h1" }],
      entries: [
        "web-layout-1-sideways-scroll",
        "web-accessibility-3-heading-order",
        "web-accessibility-4-status-words",
        "web-forms-7-link-words",
        "web-layout-3-shift",
      ],
      widths: [320, 390],
      overlays: ["rename"],
      judge: false,
    });

    test("save, and rename", async ({ page }, info) => {
      await page.clock.install();
      await page.goto(address(side));
      await seenNotice(page, info, "saved", () => page.click("#save"), {
        kind: "status",
        advance: 10000,
      });
      await seenOverlay(page, info, "rename", page.locator("#open"));
    });
  });
}
