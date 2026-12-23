import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  projects: [
    { name: "chromium-light", use: { ...devices["Desktop Chrome"], colorScheme: "light" } },
  ],
});
