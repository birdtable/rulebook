import { defineConfig } from "vite";

export default defineConfig({
  preview: { headers: { "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'" } },
});
