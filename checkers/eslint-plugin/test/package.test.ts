// The package as a consumer gets it: packed, unpacked into a scratch folder
// and resolved from there by each subpath of its exports map, for import and
// for types (ts.packages.1). Importing each entry reads nothing and starts
// nothing (ts.modules.4). The tests read dist, so the package is built first.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { plugin } from "../src/plugin/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);

interface Manifest {
  name: string;
  version: string;
  type?: string;
  exports: Record<string, Record<string, string>>;
}

const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as Manifest;
const subpaths = Object.keys(manifest.exports);

let scratch = "";

beforeAll(() => {
  if (!existsSync(path.join(root, "dist"))) {
    throw new Error("dist is missing: run npm run build before the tests");
  }
  scratch = mkdtempSync(path.join(tmpdir(), "rulebook-pack-"));
  const packed = JSON.parse(
    execFileSync("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", scratch], {
      cwd: root,
      encoding: "utf8",
    }),
  ) as { filename: string }[];
  const tarball = packed[0]?.filename;
  if (tarball === undefined) {
    throw new Error("npm pack named no tarball");
  }
  const installed = path.join(scratch, "node_modules", manifest.name);
  mkdirSync(installed, { recursive: true });
  execFileSync("tar", ["-xzf", path.join(scratch, tarball), "-C", installed, "--strip-components=1"]);
  for (const [name, body] of Object.entries(plants)) {
    const dir = path.join(scratch, "node_modules", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name, type: "module", exports: "./index.js" }));
    writeFileSync(path.join(dir, "index.js"), body);
  }
});

// plants are packages whose import does what an entry must not, each beside
// the packed one, so the recorder that passes the entries is shown to see.
const plants: Record<string, string> = {
  "plant-file": `import { readFileSync } from "node:fs";\nexport const x = readFileSync(new URL("./package.json", import.meta.url), "utf8");\n`,
  "plant-env": `export const x = process.env.HOME;\n`,
  "plant-timer": `export const x = setTimeout(() => {}, 0);\n`,
  "plant-dependency": `import "plant-file";\nexport const x = 1;\n`,
  "plant-promises": `import { readFile } from "node:fs/promises";\nawait readFile(new URL("./package.json", import.meta.url));\n`,
  "plant-process": `import { execFileSync } from "node:child_process";\nexecFileSync(process.execPath, ["-e", ""]);\n`,
  "plant-net": `import { createServer } from "node:net";\ncreateServer();\n`,
  "plant-tls": `import { createServer } from "node:tls";\ncreateServer();\n`,
  "plant-http": `import { createServer } from "node:http";\ncreateServer();\n`,
  "plant-https": `import { createServer } from "node:https";\ncreateServer();\n`,
  "plant-dgram": `import { createSocket } from "node:dgram";\ncreateSocket("udp4").close();\n`,
  "plant-interval": `clearInterval(setInterval(() => {}, 1000));\n`,
  "plant-immediate": `clearImmediate(setImmediate(() => {}));\n`,
  "plant-fetch": `await fetch("data:,x");\n`,
  "plant-env-asked": `export const asked = "HOME" in process.env;\n`,
  "plant-env-listed": `export const listed = Object.keys(process.env);\n`,
};

describe("the read recorder", () => {
  it.each([
    ["plant-file", "fs.readFileSync"],
    ["plant-env", "env.HOME"],
    ["plant-timer", "global.setTimeout"],
    ["plant-dependency", "fs.readFileSync"],
    ["plant-promises", "fs.promises.readFile"],
    ["plant-process", "child_process.execFileSync"],
    ["plant-net", "net.createServer"],
    ["plant-tls", "tls.createServer"],
    ["plant-http", "http.createServer"],
    ["plant-https", "https.createServer"],
    ["plant-dgram", "dgram.createSocket"],
    ["plant-interval", "global.setInterval"],
    ["plant-immediate", "global.setImmediate"],
    ["plant-fetch", "global.fetch"],
    ["plant-env-asked", "env.HOME"],
    ["plant-env-listed", "env.*"],
  ])("records what importing %s does: %s", (name, read) => {
    expect(importOnce(name).seen).toContain(read);
  });
});

afterAll(() => {
  if (scratch !== "") {
    rmSync(scratch, { recursive: true, force: true });
  }
});

describe("the exports map", () => {
  it("is ESM, with one subpath per unit and no root barrel or wildcard", () => {
    expect(manifest.type).toBe("module");
    expect(subpaths).not.toContain(".");
    for (const subpath of subpaths) {
      expect(subpath).toMatch(/^\.\/[a-z][a-z-]*$/);
      expect(Object.keys(manifest.exports[subpath] ?? {})).toEqual(["types", "import"]);
    }
  });

  it("has a subpath for the plugin and one for each of its rules", () => {
    expect(subpaths.sort()).toEqual(["./plugin", ...Object.keys(plugin.rules).map((name) => `./${name}`)].sort());
    expect(plugin.meta.name).toBe(manifest.name);
    expect(plugin.meta.version).toBe(manifest.version);
  });
});

// importOnce imports specifier in a fresh node with record-reads loaded, from
// the scratch folder, and returns the entry's export names and what it read.
function importOnce(specifier: string): { names: string[]; seen: string[] } {
  const probe = [
    `const reads = globalThis[Symbol.for("rulebook.reads")];`,
    `reads.on = true;`,
    `const entry = await import(${JSON.stringify(specifier)});`,
    `reads.on = false;`,
    `console.log(JSON.stringify({ names: Object.keys(entry), seen: reads.seen }));`,
  ].join("\n");
  const run = spawnSync(
    process.execPath,
    ["--import", path.join(here, "record-reads.ts"), "--input-type=module", "--eval", probe],
    { cwd: scratch, encoding: "utf8" },
  );
  expect(run.stderr).toBe("");
  expect(run.status).toBe(0);
  return JSON.parse(run.stdout) as { names: string[]; seen: string[] };
}

describe("the packed tarball", () => {
  it.each(subpaths)("resolves %s for import, and importing it reads and starts nothing", (subpath) => {
    const out = importOnce(manifest.name + subpath.slice(1));
    expect(out.names.length).toBeGreaterThan(0);
    expect(out.names).not.toContain("default");
    expect(out.seen).toEqual([]);
  });

  it("resolves every subpath for types", () => {
    const lines = subpaths.map((subpath, i) => `import * as entry${i} from "${manifest.name}${subpath.slice(1)}";`);
    lines.push(`export const names: string[] = [${subpaths.map((_, i) => `...Object.keys(entry${i})`).join(", ")}];`);
    writeFileSync(path.join(scratch, "probe.ts"), lines.join("\n") + "\n");
    writeFileSync(
      path.join(scratch, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "nodenext",
          moduleResolution: "nodenext",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: [],
        },
        files: ["probe.ts"],
      }),
    );
    writeFileSync(path.join(scratch, "package.json"), JSON.stringify({ type: "module", private: true }));
    const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
    const run = spawnSync(process.execPath, [tsc, "-p", scratch], { cwd: scratch, encoding: "utf8" });
    expect(run.stdout + run.stderr).toBe("");
    expect(run.status).toBe(0);
  });
});
