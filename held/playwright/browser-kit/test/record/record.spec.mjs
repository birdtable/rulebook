// Both made-up pages in one run: the sweep records what it sees, and one journey says what a route
// change did.
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { everyPage } from "../../index.mjs";
import { seenRouteChange } from "../../record.mjs";

const { test } = await import(
  process.env.BROWSER_KIT_PLAYWRIGHT ?? "@playwright/test"
);
const here = import.meta.dirname;
const address = (name) =>
  pathToFileURL(join(here, "pages", `${name}.html`)).href;

for (const side of ["good", "bad"]) {
  test.describe(`side-${side}`, () => {
    everyPage(test, {
      pages: [{ name: "parcels", path: address(side), ready: "main h1" }],
      entries: [
        "web-layout-5-small-target",
        "web-accessibility-6-clipped-text",
        "web-accessibility-6-zoom-off",
      ],
      widths: [390],
      parts: {
        path: "design/parts.json",
        file: join(here, "design/parts.json"),
      },
      judge: false,
    });

    test("open invoices", async ({ page }, info) => {
      await page.goto(address(side));
      await seenRouteChange(page, info, "open-invoices", () =>
        page.click("nav a"),
      );
    });
  });
}
