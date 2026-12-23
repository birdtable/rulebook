import { defineConfig, devices } from "@playwright/test";

const schemes = ["light", "dark"] as const;

export default defineConfig({
  projects: schemes.map((colorScheme) => ({ name: colorScheme, use: { ...devices["Desktop Chrome"], colorScheme } })),
});

export const listed = defineConfig({
  projects: [
    { name: "chromium-light", use: { ...devices["Desktop Chrome"], colorScheme: "light" } },
    { name: "chromium-dark", use: { ...devices["Desktop Chrome"], colorScheme: "dark" } },
  ],
});
