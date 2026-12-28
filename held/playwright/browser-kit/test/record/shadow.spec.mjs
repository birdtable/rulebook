// What stands in an open shadow root is looked at as what stands in the page.
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { everyPage } from "../../index.mjs";

const { test } = await import(
  process.env.BROWSER_KIT_PLAYWRIGHT ?? "@playwright/test"
);
const here = import.meta.dirname;

for (const side of ["shadow-good", "shadow-bad"]) {
  test.describe(`side-${side}`, () => {
    everyPage(test, {
      pages: [
        {
          name: "parcels",
          path: pathToFileURL(join(here, "pages", `${side}.html`)).href,
          ready: "main h1",
        },
      ],
      entries: [
        "web-layout-5-small-target",
        "web-accessibility-6-clipped-text",
        "web-accessibility-6-zoom-off",
        "web-layout-6-press",
        "web-layout-2-long-text",
        "web-forms-1-field-markup",
        "web-accessibility-12-handlers",
        "web-accessibility-3-heading-order",
      ],
      widths: [390],
      parts: {
        path: "design/shadow-parts.json",
        file: join(here, "design/shadow-parts.json"),
      },
      judge: false,
    });
  });
}
