// The corpus: each plant is a made-up page or a rule that only an instruction stands for.
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { seenCorpus } from "../../journeys.mjs";
import { fields } from "../../looks.mjs";

const { test } = await import(
  process.env.BROWSER_KIT_PLAYWRIGHT ?? "@playwright/test"
);
const here = import.meta.dirname;

test.describe("side-corpus", () => {
  test("the plants", async ({ page }, info) => {
    await seenCorpus(
      info,
      "plants/list.txt",
      join(here, "plants/list.txt"),
      async (plant) => {
        const file = join(here, "plants", `${plant}.html`);
        if (!existsSync(file)) return { caught: false, instruction: true };
        await page.goto(pathToFileURL(file).href);
        return {
          caught: (await fields(page)).unlabelled > 0,
          instruction: false,
        };
      },
    );
  });
});
