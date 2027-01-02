// The journey settings: two engines, at 1440 and 390 px, in light and dark. A
// focused, skipped, expected-to-fail or retried test fails the run (no-skip.mjs).

/*
 *   // playwright.config.mjs
 *   import { journeys } from "./held/playwright/shared.mjs";
 *   export default journeys({ testDir: "journeys", webServer: { ... } });
 */
import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

export function journeys({ use, ...own } = {}) {
  const projects = [];
  for (const browserName of ["chromium", "webkit"]) {
    for (const width of [1440, 390]) {
      for (const colorScheme of ["light", "dark"]) {
        projects.push({
          name: `${browserName}-${width}-${colorScheme}`,
          use: { browserName, colorScheme, viewport: { width, height: 900 } },
        });
      }
    }
  }
  return defineConfig({
    ...own,
    use,
    forbidOnly: true,
    retries: 0,
    reporter: [["list"], [fileURLToPath(new URL("no-skip.mjs", import.meta.url))]],
    projects,
  });
}
