// The two pages in a browser, hosted: the good one has nothing, the bad one
// has each thing it was made with.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { look } from "../index.mjs";
import { cases } from "../matrix.mjs";

const runs = (name) =>
  cases({
    pages: [
      {
        name,
        path: new URL(`./pages/${name}.html`, import.meta.url).href,
        ready: "main h1",
      },
    ],
    widths: [390],
    themes: ["light"],
  });

test("the good page has no finding", async ({ page }) => {
  const [run] = runs("good");
  const { findings, notJudged, items } = await look(page, run, {
    axe: AxeBuilder,
  });
  expect(findings).toEqual([]);
  expect(notJudged).toEqual([]);
  const contrast = items.find((item) => item.item === "contrast-look");
  expect(contrast?.passed).toBeGreaterThan(0);
  expect(contrast?.failed).toBe(0);
});

test("the bad page is told apart by each entry it breaks", async ({ page }) => {
  const [run] = runs("bad");
  const { findings } = await look(page, run, { axe: AxeBuilder });
  const found = new Set(findings.map((finding) => finding.entry));
  expect([...found].sort()).toEqual([
    "web-accessibility-1-axe",
    "web-layout-1-past-its-box",
    "web-layout-1-sideways-scroll",
    "web-layout-5-small-target",
    "web-testing-10-console",
  ]);
  expect(JSON.stringify(findings)).not.toContain("never quoted");
});

test("a page that draws late is measured once it has drawn", async ({
  page,
}) => {
  const [run] = runs("late");
  const { findings } = await look(page, run, {});
  expect(findings.map((finding) => finding.entry)).toContain(
    "web-layout-5-small-target",
  );
});
