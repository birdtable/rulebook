import { build } from "esbuild";

await build({ entryPoints: ["src/handler.ts"], bundle: true, outfile: "dist/handler.js" });
