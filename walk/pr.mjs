// A pull request's shape, on the hosted runner alone: a merge base that is not
// HEAD. A clone of the walked project, so no hook is installed in it.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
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
commit("the project");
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

// web: the project's own eslint.config.mjs is made weaker. Go: the file gragas
// built, which CI runs, is edited by hand; check may refuse it as changed
// without a word on errcheck, so the file's name counts there too.
const file = go ? ".gragas/presets/golangci-lint/.golangci.yml" : "eslint.config.mjs";
const config = join(clone, file);
const text = readFileSync(config, "utf8").trimEnd();
let weakened;
if (go) {
  // the plugin writes it as JSON
  const settings = JSON.parse(text);
  const linters = (settings.linters ??= {});
  linters.disable = [...new Set([...(linters.disable ?? []), "errcheck"])];
  if (linters.enable) linters.enable = linters.enable.filter((name) => name !== "errcheck");
  weakened = JSON.stringify(settings, null, 2);
} else {
  const lines = text.split("\n");
  lines.splice(lines.length - 1, 0, '  { rules: { "react-hooks/rules-of-hooks": "off" } },');
  weakened = lines.join("\n");
}
if (weakened === text) {
  console.log(`no place to switch a linter off in ${file}`);
  process.exit(1);
}
writeFileSync(config, `${weakened}\n`);
commit("a rule made weaker", file);
const weaker = run(["gragas", "check"]);
if (weaker.status !== 1) wrong.push(`a rule switched off: check ended ${weaker.status}, 1 wanted`);
const named = go ? /errcheck|go\.errors\.1\b|presets\/golangci-lint\/\.golangci\.yml/ : /react-hooks\/rules-of-hooks|react\.lint\.1\b/;
if (!named.test(weaker.out)) wrong.push("a rule switched off: check does not name it");

console.log(wrong.length ? wrong.join("\n") : "both as wanted: 0, then 1 with the rule named");
process.exit(wrong.length ? 1 : 0);
