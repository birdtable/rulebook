// The proof that a release folder installs by its tag: it is committed and tagged in a throwaway repository,
// installed from that tag by pnpm and by npm, install scripts off, into small made-up projects whose ESLint and
// TypeScript configs extend the package's files by their paths. A bad file is red by the rule's own name, a good
// one is green, and what was installed is byte for byte what was tagged.
// usage: node proof.mjs <release folder or -> <pnpm>   (- makes a folder from the presets of this tree)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const [given, pnpm] = process.argv.slice(2);
assert.ok(given && pnpm, "usage: node proof.mjs <release folder or -> <pnpm>");

const work = mkdtempSync(join(tmpdir(), "npm-install-"));

function run(command, args, cwd) {
  const out = spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: 1 << 26 });
  if (out.error) throw out.error;
  return { status: out.status, stdout: out.stdout, said: out.stdout + out.stderr };
}

function must(command, args, cwd) {
  const out = run(command, args, cwd);
  assert.equal(out.status, 0, `${command} ${args.join(" ")}:\n${out.said}`);
  return out.stdout;
}

function write(dir, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), typeof text === "string" ? text : `${JSON.stringify(text, null, 2)}\n`);
  }
}

function filesUnder(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : filesUnder(path, base);
    return [relative(base, path)];
  });
}

// A release folder as `gragas release` lays the presets out, for a run that has no release folder to read.
function madeFolder() {
  const folder = join(work, "made");
  for (const preset of ["ast-grep/rules.yml", "eslint/eslint.config.js", "tsc/tsconfig.json"]) {
    mkdirSync(dirname(join(folder, "presets", preset)), { recursive: true });
    copyFileSync(join(root, "presets", preset), join(folder, "presets", preset));
  }
  copyFileSync(join(here, "package.json"), join(folder, "package.json"));
  copyFileSync(join(root, "LICENSE"), join(folder, "LICENSE"));
  return folder;
}

const folder = given === "-" ? madeFolder() : resolve(given);
const { name, version } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
const tag = `v${version}`;

function tagRepo(source, label) {
  const repo = join(work, label);
  cpSync(source, repo, { recursive: true });
  const git = (...args) => must("git", ["-c", "user.name=proof", "-c", "user.email=proof@example.invalid", "-c", "core.autocrlf=false", ...args], repo);
  git("init", "--quiet", "--initial-branch=main");
  git("add", "--all", "--force");
  git("commit", "--quiet", "--no-verify", "-m", tag);
  git("tag", "-a", tag, "-m", tag);
  const tagged = git("ls-tree", "-r", "-z", "--name-only", tag).split("\0").filter(Boolean).sort();
  return { tagged, from: `git+${pathToFileURL(repo).href}#${tag}` };
}
const { tagged, from } = tagRepo(folder, "repo");

// The lint plugins, ESLint and TypeScript are the project's own, at the versions named beside the pairs' tools.
const tools = JSON.parse(readFileSync(join(root, ".github/ci/pairs-tools/package.json"), "utf8")).devDependencies;

// What a project installs for the folder's preset: the packages it imports, ESLint and TypeScript.
const imported = [...readFileSync(join(folder, "presets/eslint/eslint.config.js"), "utf8").matchAll(/^import \w+ from "([^"]+)";$/gm)].map((m) => m[1]);
const needed = Object.fromEntries([...imported, "eslint", "typescript"].map((n) => {
  assert.ok(tools[n], `no version is named for ${n}`);
  return [n, tools[n]];
}));

const installers = {
  npm: (dir) => must("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], dir),
  pnpm: (dir) => must(pnpm, ["install", "--ignore-scripts", "--no-frozen-lockfile", "--store-dir", join(work, "store")], dir),
};

function project(label, installer, devDependencies, files) {
  const dir = join(work, label);
  write(dir, {
    "package.json": { name: label, version: "0.0.0", private: true, type: "module", devDependencies: { ...devDependencies, [name]: from } },
    "pnpm-workspace.yaml": "packages: []\n",
    ...files,
  });
  installers[installer](dir);
  return dir;
}

function sameAsTagged(dir) {
  const installed = join(dir, "node_modules", name);
  assert.deepEqual(filesUnder(installed).sort(), tagged, `${installed}: not the files of ${tag}`);
  for (const path of tagged) {
    assert.ok(readFileSync(join(installed, path)).equals(readFileSync(join(folder, path))), `${path}: not the tagged bytes`);
  }
}

const eslintFiles = {
  "eslint.config.js": `import preset from "${name}/presets/eslint/eslint.config.js";

export default [...preset, { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } } }];
`,
  "tsconfig.json": { compilerOptions: { strict: true, noEmit: true }, include: ["src"] },
  "src/good.ts": "export const answer = 42;\n",
  "src/bad.ts": `// eslint-disable-next-line no-console
console.log("hidden");
console.log("shown");
`,
};
const redRules = ["@eslint-community/eslint-comments/require-description", "no-console"];

function lint(dir, file) {
  return run(process.execPath, [join(dir, "node_modules/eslint/bin/eslint.js"), "--format", "json", file], dir);
}

const bounds = [
  "src/first.ts",
  `export function first(values: readonly number[]): number {
  return values[0];
}
`,
];
const guarded = `export function first(values: readonly number[]): number {
  return values[0] ?? 0;
}
`;

function compile(dir, config, source) {
  write(dir, { "tsconfig.json": config, [bounds[0]]: source });
  return run(process.execPath, [join(dir, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.json", "--pretty", "false"], dir);
}

// The package holds one base file; the module mode is the project's own.
const extending = (file, own = {}) => ({ extends: `${name}/presets/tsc/${file}`, compilerOptions: own, include: ["src"] });

const modes = {
  application: { module: "esnext", moduleResolution: "bundler", noEmit: true },
  library: { module: "nodenext", moduleResolution: "nodenext", declaration: true, outDir: "dist", rootDir: "src" },
};

// Read only when the workspace case is red: the release with every lint package as an optional peer at "*",
// installed into an empty project and into one that has some of them. Nothing may arrive but the package.
function peersFetchNothing() {
  const preset = readFileSync(join(folder, "presets/eslint/eslint.config.js"), "utf8");
  const names = [...preset.matchAll(/^import \w+ from "([^"]+)";$/gm)].map((m) => m[1]).concat("eslint", "typescript").sort();
  const variant = join(work, "peers");
  cpSync(folder, variant, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(variant, "package.json"), "utf8"));
  manifest.peerDependencies = Object.fromEntries(names.map((n) => [n, "*"]));
  manifest.peerDependenciesMeta = Object.fromEntries(names.map((n) => [n, { optional: true }]));
  write(variant, { "package.json": manifest });
  const peers = tagRepo(variant, "repo-peers");

  // The packages a project's lock file names, and those its node_modules holds.
  const locked = {
    npm: (dir) => Object.keys(JSON.parse(readFileSync(join(dir, "package-lock.json"), "utf8")).packages).filter(Boolean),
    pnpm: (dir) => {
      let text = "";
      try { text = readFileSync(join(dir, "pnpm-lock.yaml"), "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
      const section = /^packages:\n((?:(?: .*)?\n)*)/m.exec(text)?.[1] ?? "";
      return section.split("\n").filter((line) => /^  \S.*:$/.test(line)).map((line) => line.trim());
    },
  };
  const held = (dir) => {
    const at = join(dir, "node_modules");
    const list = (path) => { try { return readdirSync(path); } catch (e) { if (e.code !== "ENOENT") throw e; return []; } };
    return [...list(at), ...list(join(at, ".pnpm")), ...list(join(at, ".pnpm/node_modules"))]
      .flatMap((entry) => (entry.startsWith("@") && !entry.includes("+") ? list(join(at, entry)).map((n) => `${entry}/${n}`) : [entry]))
      .filter((entry) => !entry.startsWith(".") && entry !== "node_modules" && entry !== "lock.yaml");
  };
  const some = Object.fromEntries(["eslint-plugin-check-file", "eslint-plugin-zod"].map((n) => [n, tools[n]]));
  const runs = [["npm", ""], ["pnpm", "packages: []\n"], ["pnpm", "packages: []\nautoInstallPeers: true\n"]];
  for (const [index, [installer, settings]] of runs.entries()) {
    for (const [kind, devDependencies] of [["empty", {}], ["partial", some]]) {
      const dir = join(work, `peers-${index}-${kind}`);
      const manifestOf = (deps) => ({ name: "peers", version: "0.0.0", private: true, type: "module", devDependencies: deps });
      write(dir, { "package.json": manifestOf(devDependencies), "pnpm-workspace.yaml": settings || "packages: []\n" });
      installers[installer](dir);
      const before = { locked: new Set(locked[installer](dir)), held: new Set(held(dir)) };
      write(dir, { "package.json": manifestOf({ ...devDependencies, [name]: peers.from }) });
      installers[installer](dir);
      const extra = [...locked[installer](dir).filter((n) => !before.locked.has(n)), ...held(dir).filter((n) => !before.held.has(n))]
        .filter((n) => !new RegExp(`(^|[/'])${name}(@|$)`).test(n));
      console.log(`peers ${installer} ${settings.includes("autoInstall") ? "autoInstallPeers " : ""}${kind}: ${extra.length ? `fetched ${[...new Set(extra)].join(" ")}` : "nothing beyond the package"}`);
    }
  }
  const space = join(work, "workspace-peers");
  write(space, {
    "package.json": { name: "workspace", version: "0.0.0", private: true },
    "pnpm-workspace.yaml": 'packages:\n  - "inner"\n',
    "inner/package.json": { name: "inner", version: "0.0.0", private: true, type: "module", devDependencies: { ...needed, [name]: peers.from } },
    ...Object.fromEntries(Object.entries(eslintFiles).map(([path, text]) => [`inner/${path}`, text])),
  });
  installers.pnpm(space);
  const out = lint(join(space, "inner"), "src/bad.ts");
  console.log(`peers pnpm workspace: status ${out.status}\n${out.said}`);
}

try {
  for (const installer of Object.keys(installers)) {
    const es = project(`eslint-${installer}`, installer, needed, eslintFiles);
    sameAsTagged(es);
    const bad = lint(es, "src/bad.ts");
    assert.equal(bad.status, 1, `${installer}, the bad file:\n${bad.said}`);
    const found = JSON.parse(bad.stdout)[0].messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
    assert.deepEqual([...new Set(found)].sort(), redRules, `${installer}, the bad file:\n${bad.said}`);
    const good = lint(es, "src/good.ts");
    assert.equal(good.status, 0, `${installer}, the good file:\n${good.said}`);
    console.log(`ok ${installer}: ESLint is red on the bad file by ${redRules.join(" and ")}, green on the good one`);

    const ts = project(`tsc-${installer}`, installer, { typescript: tools.typescript }, {});
    sameAsTagged(ts);
    // Without the package's file the bad source compiles, so the red below is the package's own flag.
    const plain = compile(ts, { compilerOptions: { strict: true, noEmit: true }, include: ["src"] }, bounds[1]);
    assert.equal(plain.status, 0, `${installer}, the bad file without the preset:\n${plain.said}`);
    for (const [mode, own] of Object.entries(modes)) {
      const red = compile(ts, extending("tsconfig.json", own), bounds[1]);
      assert.notEqual(red.status, 0, `${installer}, ${mode}, the bad file is green`);
      assert.match(red.said, /^src\/first\.ts\(2,3\): error TS2322: /m, `${installer}, ${mode}:\n${red.said}`);
      const green = compile(ts, extending("tsconfig.json", own), guarded);
      assert.equal(green.status, 0, `${installer}, ${mode}, the good file:\n${green.said}`);
      console.log(`ok ${installer}: the ${mode} project is red on the bad file by TS2322, green on the good one`);
    }
    const missing = compile(ts, extending("tsconfig.missing.json"), guarded);
    assert.notEqual(missing.status, 0, `${installer}: a file the package lacks is green`);
    assert.match(missing.said, /error TS6053: /, `${installer}, a file the package lacks:\n${missing.said}`);
    console.log(`ok ${installer}: a file the package lacks is TS6053`);
  }

  // ast-grep reads its rule folder inside the installed package, which the project's .gitignore covers, through
  // npm's folder and through pnpm's link. The planted finding must appear.
  const astGrep = join(work, "ast-grep");
  const pinned = JSON.parse(readFileSync(join(root, ".github/ci/prove-tools/package.json"), "utf8")).dependencies["@ast-grep/cli"];
  write(astGrep, { "package.json": { name: "tool", version: "0.0.0", private: true, dependencies: { "@ast-grep/cli": pinned } } });
  installers.npm(astGrep);
  const planted = "arch-layers-6-source-path";
  for (const installer of Object.keys(installers)) {
    const dir = project(`ast-grep-${installer}`, installer, {}, {
      ".gitignore": "node_modules/\n",
      "sgconfig.yml": `ruleDirs:\n  - node_modules/${name}/presets/ast-grep\n`,
      "src/planted.ts": 'import inner from "other-package/src/inner";\nexport const answer = inner;\n',
    });
    sameAsTagged(dir);
    must("git", ["init", "--quiet"], dir);
    const scan = run(join(astGrep, "node_modules/@ast-grep/cli-linux-x64-gnu/ast-grep"), ["scan", "--no-ignore", "hidden", "--json=compact"], dir);
    assert.ok(scan.stdout.startsWith("["), `${installer}, ast-grep:\n${scan.said}`);
    const hits = JSON.parse(scan.stdout).map((m) => `${m.ruleId} ${m.file}`);
    assert.ok(hits.includes(`${planted} src/planted.ts`), `${installer}, ast-grep: the planted finding is missing, found [${hits.join(", ")}]\n${scan.said}`);
    console.log(`ok ${installer}: ast-grep reads the package's rules under an ignored node_modules and finds the planted line`);
  }

  // An ESLint too old for the preset ends in ESLint's own crash, status 2, on the good file too: never green.
  const old = project("eslint-old", "npm", { ...needed, eslint: "8.57.1" }, eslintFiles);
  const crashed = lint(old, "src/good.ts");
  assert.equal(crashed.status, 2, `ESLint 8.57.1, the good file:\n${crashed.said}`);
  assert.match(crashed.said, /ESLint: 8\.57\.1/, crashed.said);
  console.log(`ok ESLint 8.57.1 is refused:\n${crashed.said}`);

  // A pnpm workspace with ESLint and its plugins in the inner package alone: the preset's imports are resolved
  // from the installed file, not from the project's config.
  const space = join(work, "workspace");
  const inner = join(space, "inner");
  write(space, {
    "package.json": { name: "workspace", version: "0.0.0", private: true },
    "pnpm-workspace.yaml": 'packages:\n  - "inner"\n',
    "inner/package.json": { name: "inner", version: "0.0.0", private: true, type: "module", devDependencies: { ...needed, [name]: from } },
    ...Object.fromEntries(Object.entries(eslintFiles).map(([path, text]) => [`inner/${path}`, text])),
  });
  installers.pnpm(space);
  const there = lint(inner, "src/bad.ts");
  if (there.status !== 1) {
    console.log(`red pnpm workspace, the inner package's plugins (status ${there.status}):\n${there.said}`);
    peersFetchNothing();
  }
  assert.equal(there.status, 1, `pnpm workspace, the bad file:\n${there.said}`);
  const seen = JSON.parse(there.stdout)[0].messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
  assert.deepEqual([...new Set(seen)].sort(), redRules, `pnpm workspace, the bad file:\n${there.said}`);
  assert.equal(lint(inner, "src/good.ts").status, 0, "pnpm workspace: the good file is red");
  console.log("ok pnpm workspace: the preset finds the inner package's plugins");

  // The whole list a project is told to install, with npm and pnpm, no flag told. npm itself judges each
  // package beside ESLint, so every one that refuses is named; red as long as npm refuses the list.
  const listed = { ...tools, [name]: from };
  const whole = (label) => {
    const dir = join(work, label);
    write(dir, { "package.json": { name: label, version: "0.0.0", private: true, type: "module", devDependencies: listed }, "pnpm-workspace.yaml": "packages: []\n" });
    return dir;
  };
  const listedByPnpm = whole("full-pnpm");
  installers.pnpm(listedByPnpm);
  for (const [plugin, at] of Object.entries(tools)) {
    const dir = join(work, "one", plugin.replace("/", "+"));
    write(dir, { "package.json": { name: "one", version: "0.0.0", private: true, devDependencies: { eslint: tools.eslint, typescript: tools.typescript, [plugin]: at } } });
    const out = run("npm", ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"], dir);
    if (out.status !== 0) console.log(`refuses ESLint ${tools.eslint}: ${plugin}@${at}\n${out.said.split("\n").filter((line) => /peer|ERESOLVE/.test(line)).join("\n")}`);
  }
  installers.npm(whole("full-npm"));
  // pnpm only warns on a peer it cannot meet, so it is asked for them by name.
  const peerIssues = run(pnpm, ["peers", "check"], listedByPnpm);
  assert.equal(peerIssues.status, 0, `pnpm, the full list:\n${peerIssues.said}`);
  console.log("ok npm and pnpm install the full list, no peer unmet");
} finally {
  rmSync(work, { recursive: true, force: true });
}
