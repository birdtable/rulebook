import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  projects: [
    { name: "chromium-light", use: { ...devices["Desktop Chrome"], colorScheme: "light" } },
    { name: "chromium-dark", use: { ...devices["Desktop Chrome"], colorScheme: "dark" } },
    { name: "webkit-light", use: { ...devices["Desktop Safari"], colorScheme: "light" } },
    { name: "webkit-dark", use: { ...devices["Desktop Safari"], colorScheme: "dark" } },
  ],
});
