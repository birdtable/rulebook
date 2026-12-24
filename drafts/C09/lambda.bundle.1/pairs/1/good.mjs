import { statSync } from "node:fs";
import { build } from "esbuild";

await build({ entryPoints: ["src/handler.ts"], bundle: true, outfile: "dist/handler.js" });
if (statSync("dist/handler.js").size > 500_000) throw new Error("handler is over its 500 kB budget");
