// Plants a repository, suppresses its errors with the pinned ESLint, then grows it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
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

// planted commits the base's files, then writes the change's over them.
function planted(base, change, linked) {
  const at = mkdtempSync(join(tmpdir(), "eslint-suppressions-"));
  const run = (command, args, cwd = at) => {
    const out = spawnSync(command, args, { cwd, encoding: "utf8" });
    return { status: out.status, said: out.stdout + out.stderr };
  };
  const git = (...args) => {
    const out = run("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args]);
    assert.equal(out.status, 0, out.said);
    return out.said.trim();
  };
  const write = (files) => {
    for (const [path, text] of Object.entries(files)) {
      if (text === null) {
        rmSync(join(at, path));
        continue;
      }
      mkdirSync(dirname(join(at, path)), { recursive: true });
      writeFileSync(join(at, path), text);
    }
  };
  if (linked === undefined) {
    symlinkSync(here("../node_modules"), join(at, "node_modules"));
  } else {
    for (const [name, to] of Object.entries({ eslint: here("../node_modules/eslint"), ...linked })) {
      const from = join(at, "node_modules", name);
      mkdirSync(dirname(from), { recursive: true });
      symlinkSync(resolve(at, to), from, "junction");
    }
  }
  git("init", "-q");
  write(base);
  git("add", ...Object.keys(base));
  git("commit", "-q", "-m", "base");
  const head = git("rev-parse", "HEAD");
  write(change);
  const ratchet = (folder, ...args) => {
    const out = run(process.execPath, [here("../ratchet.mjs"), head, ...args], join(at, folder));
    assert.equal(git("worktree", "list").split("\n").length, 1, "the base's worktree is left behind");
    return out;
  };
  mkdirSync(join(at, "web"), { recursive: true });
  symlinkSync(here("../node_modules"), join(at, "web/node_modules"));
  return ratchet;
}

const on = 'export default [{ rules: { "no-var": "error" } }];\n';
const one = "var a = 1;\nexport default a;\n";
const two = "var a = 1; var b = 2;\nexport default a + b;\n";
const held = (count) => JSON.stringify({ "old.js": { "no-var": { count } } });
const refused = (out, status, finding) => {
  assert.equal(out.status, status, out.said);
  assert.match(out.said, finding);
};

test("a configuration above the ratchet's folder is found, under any name ESLint reads", () => {
  for (const [name, text] of [
    ["eslint.config.js", on],
    ["eslint.config.cjs", 'module.exports = [{ rules: { "no-var": "error" } }];\n'],
  ]) {
    const ratchet = planted(
      { "package.json": '{"type":"module"}', [name]: text, "web/old.js": "export default 1;\n", "web/eslint-suppressions.json": "{}" },
      { "web/old.js": one, "web/eslint-suppressions.json": held(1) },
    );
    refused(ratchet("web", "--new", "no-var"), 1, /no-var: 1 suppressed, 0 at the merge base/);
  }
});

test("what the base's configuration imports is the base's", () => {
  const ratchet = planted(
    {
      "eslint.config.js": 'import rules from "./rules.js";\nexport default [{ rules }];\n',
      "rules.js": 'export default { "no-var": "error" };\n',
      "old.js": "export default 1;\n",
      "eslint-suppressions.json": "{}",
    },
    { "eslint.config.js": on, "rules.js": "export default {};\n", "old.js": one, "eslint-suppressions.json": held(1) },
  );
  refused(ratchet(".", "--new", "no-var"), 1, /no-var: 1 suppressed, 0 at the merge base/);
});

test("with no suppressions file at the base, a rule that was on holds every file the change touches", () => {
  const touched = planted({ "eslint.config.js": on, "old.js": one }, { "old.js": two, "eslint-suppressions.json": held(2) });
  refused(touched(".", "--new", "no-var"), 1, /no-var: 2 suppressed, 0 at the merge base/);
  const left = planted({ "eslint.config.js": on, "old.js": one }, { "eslint-suppressions.json": held(1) });
  const out = left(".", "--new", "no-var");
  assert.equal(out.status, 0, out.said);
});

test("a suppressions file the base has at another place is not passed by", () => {
  const ratchet = planted(
    { "eslint.config.js": on, "old.js": one, "eslint-suppressions.json": held(1) },
    { "old.js": two, "other.json": held(2), "eslint-suppressions.json": null },
  );
  refused(ratchet(".", "--file", "other.json", "--new", "no-var"), 2, /eslint-suppressions\.json there is gone/);
  refused(ratchet(".", "--file", "other.json", "--old", "eslint-suppressions.json"), 1, /2 suppressed, 1 at the merge base/);
});

test("a new package beside a sibling that stands takes its first baseline", () => {
  const ratchet = planted(
    { "eslint.config.js": on, "sibling/eslint-suppressions.json": "{}", "web/old.js": one },
    { "web/eslint-suppressions.json": held(1) },
  );
  const out = ratchet("web", "--new", "no-var");
  assert.equal(out.status, 0, out.said);
});

test("a configuration given by --config is the base's, under any name", () => {
  const ratchet = planted(
    {
      "package.json": '{"type":"module","scripts":{"lint":"eslint --config lint.config.js ."}}',
      "lint.config.js": on,
      "old.js": "export default 1;\n",
      "eslint-suppressions.json": "{}",
    },
    { "old.js": one, "eslint-suppressions.json": held(1) },
  );
  refused(ratchet(".", "--new", "no-var"), 2, /name it with --config/);
  refused(ratchet(".", "--config", "lint.config.js", "--new", "no-var"), 1, /no-var: 1 suppressed, 0 at the merge base/);
  refused(ratchet(".", "--config", "other.config.js", "--new", "no-var"), 2, /no other\.config\.js at the merge base/);
});

test("a base with no configuration at all is ESLint's first day, and one elsewhere is exit 2", () => {
  const change = { "eslint.config.js": on, "old.js": two, "eslint-suppressions.json": held(2) };
  const first = planted({ "old.js": one }, change)(".", "--new", "no-var");
  assert.equal(first.status, 0, first.said);
  refused(planted({ "old.js": one, "tools/eslint.config.js": on }, change)(".", "--new", "no-var"), 2, /configuration/);
});

test("a package of the repository that the configuration imports is the base's", () => {
  const shared = "packages/eslint-config";
  const ratchet = planted(
    {
      "package.json": '{"type":"module"}',
      [`${shared}/package.json`]: '{"name":"@acme/eslint-config","type":"module","main":"index.js"}',
      [`${shared}/index.js`]: on,
      "eslint.config.js": 'import shared from "@acme/eslint-config";\nexport default [...shared];\n',
      "old.js": "export default 1;\n",
      "eslint-suppressions.json": "{}",
    },
    { [`${shared}/index.js`]: "export default [];\n", "eslint.config.js": on, "old.js": one, "eslint-suppressions.json": held(1) },
    { "@acme/eslint-config": shared },
  );
  refused(ratchet(".", "--new", "no-var"), 1, /no-var: 1 suppressed, 0 at the merge base/);
});

test("a file the base's configuration does not lint had every rule off", () => {
  const ratchet = planted(
    { "eslint.config.js": 'export default [{ ignores: ["old.js"] }];\n', "old.js": "const a = 1;\nexport default a;\n", "eslint-suppressions.json": "{}" },
    { "eslint.config.js": on, "old.js": one, "eslint-suppressions.json": held(1) },
  );
  const out = ratchet(".", "--new", "no-var");
  assert.equal(out.status, 0, out.said);
});

test("a temporary folder reached through a link leaves no worktree behind", () => {
  const ratchet = planted(
    { "eslint.config.js": "export default [];\n", "old.js": "const a = 1;\nexport default a;\n", "eslint-suppressions.json": "{}" },
    { "eslint.config.js": on, "old.js": one, "eslint-suppressions.json": held(1) },
  );
  const holder = mkdtempSync(join(tmpdir(), "linked-temp-"));
  const link = join(holder, "link");
  mkdirSync(join(holder, "real"));
  symlinkSync(join(holder, "real"), link, "junction");
  const before = process.env.TMPDIR;
  process.env.TMPDIR = link;
  try {
    const out = ratchet(".", "--new", "no-var");
    assert.equal(out.status, 0, out.said);
  } finally {
    if (before === undefined) {
      delete process.env.TMPDIR;
    } else {
      process.env.TMPDIR = before;
    }
  }
});

test("an eslintrc alone at the base is exit 2 and says flat configurations only", () => {
  const ratchet = planted(
    { "package.json": '{"devDependencies":{"eslint":"9"}}', ".eslintrc.json": "{}", "old.js": "export default 1;\n" },
    { "eslint.config.js": on, "old.js": one, "eslint-suppressions.json": held(1) },
  );
  refused(ratchet(".", "--new", "no-var"), 2, /flat configurations only/);
});

test("a package.json of the base that does not parse is named", () => {
  const ratchet = planted(
    { "fixtures/package.json": "not json", "old.js": "export default 1;\n" },
    { "eslint.config.js": on, "old.js": one, "eslint-suppressions.json": held(1) },
  );
  refused(ratchet(".", "--new", "no-var"), 2, /fixtures\/package\.json/);
});
