// Plants a repository, suppresses its errors with the pinned ESLint, then grows it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

function repository() {
  const at = mkdtempSync(join(tmpdir(), "eslint-suppressions-"));
  const run = (command, args) => {
    const out = spawnSync(command, args, { cwd: at, encoding: "utf8" });
    return { status: out.status, said: out.stdout + out.stderr };
  };
  const git = (...args) => {
    const out = run("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args]);
    assert.equal(out.status, 0, out.said);
    return out.said.trim();
  };
  const write = (path, text) => writeFileSync(join(at, path), text);
  symlinkSync(here("../node_modules"), join(at, "node_modules"));
  write("eslint.config.js", 'export default [{ rules: { "no-var": "error", eqeqeq: "error" } }];\n');
  write("old.js", "var a = 1;\nexport default a;\n");
  const eslint = (...args) => run(process.execPath, [here("../node_modules/eslint/bin/eslint.js"), ...args, "old.js"]);
  git("init", "-q");
  const suppressed = eslint("--suppress-all");
  assert.equal(suppressed.status, 0, suppressed.said);
  git("add", "old.js", "eslint.config.js", "eslint-suppressions.json");
  git("commit", "-q", "-m", "base");
  const base = git("rev-parse", "HEAD");
  const ratchet = (...args) => run(process.execPath, [here("../ratchet.mjs"), ...args]);
  const move = (from, to) => renameSync(join(at, from), join(at, to));
  return { write, move, eslint, ratchet: (...args) => ratchet(base, ...args), bare: ratchet };
}

test("an unchanged repository passes", () => {
  const r = repository();
  const out = r.ratchet();
  assert.equal(out.status, 0, out.said);
});

test("a suppressed file that grows passes ESLint and fails the ratchet", () => {
  const r = repository();
  r.write("old.js", "var a = 1;\nexport const b = 2;\nexport default a;\n");
  assert.equal(r.eslint().status, 0);
  const out = r.ratchet();
  assert.equal(out.status, 1, out.said);
  assert.match(out.said, /old\.js: 3 lines, 2 at the merge base/);
});

test("suppressions written again with one more error fail", () => {
  const r = repository();
  r.write("old.js", "var a = 1; var b = 2;\nexport default a + b;\n");
  assert.equal(r.eslint("--suppress-all").status, 0);
  const out = r.ratchet();
  assert.equal(out.status, 1, out.said);
  assert.match(out.said, /old\.js: no-var: 2 suppressed, 1 at the merge base/);
});

test("--new admits a rule the base has off, and no rule it has on", () => {
  const r = repository();
  r.write("eslint.config.js", 'export default [{ rules: { "no-var": "error", eqeqeq: "error", "no-eval": "error" } }];\n');
  r.write("old.js", "var a = 1;\nexport default eval(a);\n");
  assert.equal(r.eslint("--suppress-all").status, 0);
  assert.equal(r.ratchet().status, 1);
  const off = r.ratchet("--new", "no-eval");
  assert.equal(off.status, 0, off.said);
  r.write("old.js", "var a = 1;\nexport default a == 1;\n");
  assert.equal(r.eslint("--suppress-all", "--pass-on-unpruned-suppressions").status, 0);
  const on = r.ratchet("--new", "eqeqeq");
  assert.equal(on.status, 1, on.said);
  assert.match(on.said, /eqeqeq: 1 suppressed, 0 at the merge base/);
});

test("a suppressions file that moved is a finding", () => {
  const r = repository();
  r.move("eslint-suppressions.json", "elsewhere.json");
  const out = r.ratchet();
  assert.equal(out.status, 1, out.said);
  assert.match(out.said, /gone, and the merge base has it/);
});

test("a base that cannot be read is exit 2", () => {
  const r = repository();
  assert.equal(r.bare().status, 2);
  assert.equal(r.bare("0123456789012345678901234567890123456789").status, 2);
});
