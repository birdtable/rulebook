// The looks by press and by the project's marks, and the journeys on forms, copies, actions and the
// notices that must stay.
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { everyPage } from "../../index.mjs";
import {
  seenCopy,
  seenDestructive,
  seenRefusedSubmit,
} from "../../journeys.mjs";
import { seenNotice } from "../../record.mjs";

const { test } = await import(
  process.env.BROWSER_KIT_PLAYWRIGHT ?? "@playwright/test"
);
const here = import.meta.dirname;
const address = (name) =>
  pathToFileURL(join(here, "pages", `${name}.html`)).href;

for (const side of ["rest-good", "rest-bad"]) {
  test.describe(`side-${side}`, () => {
    everyPage(test, {
      pages: [{ name: "depot", path: address(side), ready: "main h1" }],
      entries: [
        "web-layout-6-press",
        "web-layout-2-long-text",
        "web-forms-1-field-markup",
        "web-accessibility-12-handlers",
      ],
      widths: [320],
      themes: ["light"],
      forms: ["signup"],
      actions: ["delete-shelf"],
      judge: false,
    });

    test("forms, copy, delete and notices", async ({ page }, info) => {
      await page.setViewportSize({ width: 320, height: 900 });
      await page.clock.install();
      await page.goto(address(side));
      await seenNotice(page, info, "send-fails", () => page.click("#fail"), {
        kind: "error",
        advance: 600000,
      });
      await seenNotice(page, info, "parcels-moved", () => page.click("#sort"), {
        kind: "action",
        advance: 600000,
      });
      await seenCopy(page, info, "copy-number", () => page.click("#copy"));
      await page.fill("#email", "nobody");
      await seenRefusedSubmit(
        page,
        info,
        "signup",
        { page: "depot", state: "refused" },
        () => page.click("[type=submit]"),
      );
      await seenDestructive(
        page,
        info,
        "delete-shelf",
        () => page.click("#delete"),
        {
          reversible: true,
          safe: "#keep",
          confirm: () => page.click("#gone"),
          undo: "#undo",
        },
      );
    });
  });
}
