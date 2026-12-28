// A pull request's shape, on the hosted runner alone: a merge base that is not
// HEAD. A clone of the walked project, so no hook is installed in it.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

if (process.env.GITHUB_ACTIONS !== "true") {
  console.error("this runs on a hosted runner only");
  process.exit(1);
}

const go = process.env.PROJECT !== "web";
const project = join(process.env.RUNNER_TEMP, process.env.PROJECT);
const clone = join(process.env.RUNNER_TEMP, "pr");

function run(argv, cwd = clone) {
  console.log(`$ ${argv.join(" ")}`);
  const got = spawnSync(argv[0], argv.slice(1), { cwd, encoding: "utf8" });
  const out = `${got.stdout ?? ""}${got.stderr ?? ""}`;
  console.log(`${out}(exit ${got.status})`);
  return { status: got.status, out };
}
function must(argv, cwd) {
  const got = run(argv, cwd);
  if (got.status !== 0) process.exit(1);
  return got;
}
// -A before the install only: node_modules is not there yet
const commit = (message, what = "-A") => {
  must(["git", "add", what]);
  must(["git", "-c", "user.name=walk", "-c", "user.email=walk@example.com", "commit", "--quiet", "-m", message]);
};

must(["git", "clone", "--quiet", project, clone], project);
must(["rsync", "-a", "--delete", "--exclude=.git", "--exclude=node_modules", `${project}/`, `${clone}/`], project);
// the walk may have committed all of it already
if (run(["git", "status", "--porcelain"]).out.trim()) commit("the project");
must(["git", "update-ref", "refs/remotes/origin/main", "HEAD"]);
must(["git", "switch", "--quiet", "--create", "change"]);
must(go ? ["npm", "ci", "--no-audit", "--no-fund"] : ["pnpm", "install", "--frozen-lockfile"]);

const wrong = [];
const added = go ? "limit.go" : "src/limit.ts";
writeFileSync(join(clone, added), go ? "package main\n\nconst limit = 10\n" : "export const limit = 10;\n");
commit("a harmless change", added);
const harmless = run(["gragas", "check"]);
if (harmless.status !== 0) wrong.push(`a harmless change: check ended ${harmless.status}, 0 wanted`);
if (harmless.out.includes("the merge base is HEAD")) wrong.push("a harmless change: the merge base is HEAD");

// a rule made weaker in the project's own settings file, as a person would in a
// pull request, each on a branch of its own; the files gragas built are not
// touched
const weaken = (branch, what, file, text, named) => {
  must(["git", "switch", "--quiet", "--create", branch, "change"]);
  writeFileSync(join(clone, file), text);
  commit(`a rule made weaker, ${what}`, file);
  const got = run(["gragas", "check"]);
  if (got.status !== 1) wrong.push(`${what}: check ended ${got.status}, 1 wanted`);
  if (!named.test(got.out)) wrong.push(`${what}: check does not say ${named.source}`);
};
if (go) {
  const off = 'version: "2"\nlinters:\n  disable:\n    - errcheck\n';
  if (existsSync(join(clone, ".golangci.yml"))) {
    console.log(".golangci.yml is there already, and this step makes its own");
    process.exit(1);
  }
  // a file the preset's run does not read: check says so
  weaken("root-file", "errcheck off in a .golangci.yml at the root", ".golangci.yml", off, /tool-config/);
  // the project's own file of the preset, where check sends a person
  weaken("own-file", "errcheck off in the preset's project.yml", ".gragas/presets/golangci-lint/project.yml", off, /errcheck|go\.errors\.1\b/);
} else {
  if (!existsSync(join(clone, "eslint.config.mjs"))) {
    console.log("there is no eslint.config.mjs in the clone, so this step can't weaken one");
    process.exit(1);
  }
  const lines = readFileSync(join(clone, "eslint.config.mjs"), "utf8").trimEnd().split("\n");
  lines.splice(lines.length - 1, 0, '  { rules: { "react-hooks/rules-of-hooks": "off" } },');
  weaken("own-file", "rules-of-hooks off in eslint.config.mjs", "eslint.config.mjs", `${lines.join("\n")}\n`, /react-hooks\/rules-of-hooks|react\.lint\.1\b/);
}

console.log(wrong.length ? wrong.join("\n") : "all as wanted: 0 for the harmless change, then 1 for each weaker one");
process.exit(wrong.length ? 1 : 0);
