import { defineConfig } from "vitest/config";

export default defineConfig({ test: { maxWorkers: Number(process.env.TEST_WORKERS) } });

export const journeys = defineConfig({ test: { maxWorkers: 1 } });
