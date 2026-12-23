// Runs one side of a rule's pair that the sweep can't judge: its page, and beside it what to do
// there. journey.json is { click }, the selector whose press changes the route; parts.json is the
// design's list for expectParts.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expectParts, routeChange } from "./rules.mjs";

/** Throws what is wrong with the pair's page, so that a bad side fails and a good side passes. */
export async function holdPair(page, folder) {
  const read = (name) => {
    const path = join(folder, name);
    return existsSync(path)
      ? JSON.parse(readFileSync(path, "utf8"))
      : undefined;
  };
  const journey = read("journey.json");
  const parts = read("parts.json");
  if (journey === undefined && parts === undefined) {
    throw new Error("browser-kit: the pair names no journey and no parts");
  }
  await page.goto(pathToFileURL(join(folder, "index.html")).href);
  if (journey !== undefined)
    await routeChange(page, () => page.click(journey.click));
  if (parts !== undefined) {
    const wrong = await expectParts(page, parts);
    if (wrong.length > 0) throw new Error(`browser-kit: ${wrong.join("; ")}`);
  }
}
