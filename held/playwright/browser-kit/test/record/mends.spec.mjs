// One made-up page for each way a look once passed what it should not, or failed what it should
// not. Each expects what the look has to say.
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { look } from "../../index.mjs";
import {
  seenCopy,
  seenDestructive,
  seenRefusedSubmit,
} from "../../journeys.mjs";

import { still } from "../../rules.mjs";

const { test, expect } = await import(
  process.env.BROWSER_KIT_PLAYWRIGHT ?? "@playwright/test"
);
const address = (name) =>
  pathToFileURL(join(import.meta.dirname, "pages", `mend-${name}.html`)).href;

const seen = async (page, name, looks) => {
  const run = {
    page: "depot",
    state: "default",
    path: address(name),
    ready: "main h1",
    width: 320,
    theme: "light",
    touch: false,
    looks,
  };
  return (await look(page, run, {})).items;
};
const one = (items, name) => items.find((item) => item.item === name);
const written = (info) =>
  info.attachments.flatMap((part) => JSON.parse(part.body.toString("utf8")));

test.describe("side-mends", () => {
  test("a press comes after the look at cut text", async ({ page }) => {
    const items = await seen(page, "tabs", [
      "web-accessibility-6-clipped-text",
      "web-layout-6-press",
    ]);
    expect(one(items, "spacing-look").cut).toBe(1);
  });

  test("a slow move on a press is read where it ends", async ({ page }) => {
    const items = await seen(page, "slow", ["web-layout-6-press"]);
    expect(one(items, "press-look").moved_px).toBe(4);
  });

  test("a control the pointer cannot take is not pressed", async ({ page }) => {
    const items = await seen(page, "blocked", ["web-layout-6-press"]);
    // Of the five controls, "Keep it" alone can be pressed and read.
    expect(one(items, "control-count").controls).toBe(1);
    expect(items.filter((item) => item.item === "press-look")).toHaveLength(1);
  });

  test("a look at a press leaves the page its transitions", async ({ page }) => {
    await page.goto(address("slow"));
    await still(page, page.locator("h1"));
    const lasting = await page.evaluate(
      () => getComputedStyle(document.querySelector("#sort")).transitionDuration,
    );
    expect(lasting).toBe("0.5s");
  });

  test("a tabindex of -1 takes no focus, and a root is no control", async ({
    page,
  }) => {
    const items = await seen(page, "heard", ["web-accessibility-12-handlers"]);
    expect(one(items, "handler-look")).toMatchObject({
      handlers: 2,
      unfocusable: 1,
      keyless: 0,
    });
  });

  test("a form in a shadow root", async ({ page }, info) => {
    await page.goto(address("shadow-form"));
    await page.locator("#email").fill("nobody");
    await page.locator("#news").check();
    await seenRefusedSubmit(
      page,
      info,
      "join",
      { page: "depot", state: "refused" },
      () => page.locator("[type=submit]").click(),
    );
    const items = written(info);
    expect(one(items, "refused-submit").focus).toBe("first-invalid");
    expect(one(items, "field-look")).toMatchObject({
      value_lost: 2,
      wrong_type: 0,
    });
  });

  test("a hidden dialog is no question", async ({ page }, info) => {
    await page.goto(address("no-question"));
    await seenDestructive(
      page,
      info,
      "delete-shelf",
      () => page.click("#delete"),
      { reversible: false },
    );
    expect(one(written(info), "destructive-action").asked).toBe(false);
  });

  test("words in a node the page holds are still heard", async ({
    page,
  }, info) => {
    await page.goto(address("held-words"));
    await seenCopy(page, info, "copy-number", () => page.click("#copy"));
    expect(written(info).map((item) => item.said)).toEqual([
      "copied",
      "failed",
    ]);
  });
});
