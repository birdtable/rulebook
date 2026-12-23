// What a package manager drops, adds or rewrites when it installs a git tag or
// a packed archive. Builds a made-up package, tags it, installs it by each
// way, and compares the files by digest. Nothing of the package is run. Two
// packages of the repository itself, a public tag and the commit of this run,
// are installed from github: and held to a clone with no line end changed.
//
//   node packed.mjs            every way (npm, pnpm; git tag, packed archive)
//   node packed.mjs --self     the comparison alone, with no package manager
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const name = "@example/made-up-rules";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "packed-"));

// Each kind of file a release may hold: its tables, its generated files, and
// folders copied as they stand, whose files may have any name.
const files = {
  "rules.jsonl": '{"id":"a"}\n{"id":"b"}\n',
  "changelog.json": "{}",
  "base/rules/a.md": "a\n",
  "lang/one/b.md": "b\n",
  "program/c.md": "c\n",
  "framework/one/d.md": "d\n",
  "cloud/e.md": "e\n",
  "data/f.md": "f\n",
  "checkers/one/index.mjs": "export {};\n",
  "rulemap/other.json": "{}\n",
  LICENSE: "made up\n",
  "README.md": "# made up\n",
  "presets/tool/base.json": "{}\n",
  "presets/tool/package.json": '{"name":"inner","version":"0.0.0","files":["only.txt"]}\n',
  "presets/tool/not-in-inner-files.txt": "x\n",
  "presets/tool/package-lock.json": "{}\n",
  "presets/tool/pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
  "presets/tool/yarn.lock": "\n",
  "presets/tool/.gitignore": "ignored.txt\n",
  "presets/tool/ignored.txt": "named by the .gitignore beside it\n",
  "presets/other/.npmignore": "left-out.txt\n",
  "presets/other/left-out.txt": "named by the .npmignore beside it\n",
  "presets/other/.npmrc": "# nothing\n",
  "presets/other/.tool.yml": "a: 1\n",
  "plugins/tool/1.0.0/plugin.json": "{}\n",
  "plugins/tool/1.0.0/plugin.wasm": Buffer.from([0, 0x61, 0x73, 0x6d, 13, 10, 10, 0, 255]),
  "pairs/a/good/crlf.txt": "one\r\ntwo\r\n",
  "pairs/a/good/lf.txt": "one\ntwo\n",
  "pairs/a/good/empty.txt": "",
  "pairs/a/bad/node_modules/dep/index.js": "1\n",
  "pairs/a/bad/file.orig": "x\n",
  "pairs/a/bad/.DS_Store": "x\n",
  "pairs/a/bad/.x.swp": "x\n",
  "pairs/a/bad/npm-debug.log": "x\n",
  "pairs/a/bad/name with space.txt": "x\n",
  "pairs/a/bad/run.sh": "#!/bin/sh\n",
};
const executable = "pairs/a/bad/run.sh";

// The names that npm's documents say are always left out, and names like them,
// one file each: in a folder, in another letter case, and at the root.
const leftOut = ["._x", ".hg/x", ".svn/x", "CVS/x", ".wafpickle-1", ".lock-wscript", "config.gypi", "build/config.gypi", "archived-packages/x.txt", "bun.lockb", "bun.lock", "npm-shrinkwrap.json"];
const below = (folder, names) => Object.fromEntries(names.map((n) => [folder + n, "{}\n"]));
const otherCase = ["cvs/x", ".ds_store", "File.ORIG", "NPM-debug.log", ".NPMRC"];
const locks = { "pnpm-lock.yaml": "lockfileVersion: '9.0'\n", "yarn.lock": "\n" };

const manifest = (extra) => `${JSON.stringify({ name, version: "1.0.0", license: "MIT", ...extra }, null, 2)}\n`;
const shapes = {
  "plain package.json": { "package.json": manifest({}) },
  'files: ["**"]': { "package.json": manifest({ files: ["**"] }) },
  "files: a list that names some folders alone": { "package.json": manifest({ files: ["*.json", "*.jsonl", "pairs", "plugins", "presets"] }) },
  "plain, .gitattributes * -text": { "package.json": manifest({}), ".gitattributes": "* -text\n" },
  "names left out, in a folder": { "package.json": manifest({}), ...below("pairs/b/good/", leftOut), ...below("pairs/c/good/", otherCase), "pairs/b/good/.gitattributes": "* -text\n" },
  "names left out, at the root": { "package.json": manifest({}), ...below("", leftOut.filter((n) => n !== "npm-shrinkwrap.json")), ...locks },
};

const run = (cmd, args, cwd) =>
  // npm and pnpm are .cmd files on Windows, which only a shell starts there
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32" && cmd !== "git" });

const lay = (at, tree) => {
  for (const [p, data] of Object.entries(tree)) {
    const to = path.join(at, p);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, data);
    if (p === executable) fs.chmodSync(to, 0o755);
  }
};

const listing = (at, under = "") => {
  const out = new Map();
  for (const e of fs.readdirSync(path.join(at, under), { withFileTypes: true })) {
    const p = under ? `${under}/${e.name}` : e.name;
    if (p === ".git") continue;
    if (e.isDirectory()) for (const [k, v] of listing(at, p)) out.set(k, v);
    else if (e.isSymbolicLink()) out.set(p, "link");
    else out.set(p, createHash("sha256").update(fs.readFileSync(path.join(at, p))).digest("hex"));
  }
  return out;
};

const compare = (want, got) => ({
  dropped: [...want.keys()].filter((p) => !got.has(p)).sort(),
  changed: [...want.keys()].filter((p) => got.has(p) && got.get(p) !== want.get(p)).sort(),
  added: [...got.keys()].filter((p) => !want.has(p)).sort(),
});

const say = (title, d) => {
  const same = !d.dropped.length && !d.changed.length && !d.added.length;
  console.log(`\n${title}: ${same ? "every file the same" : ""}`);
  for (const [word, list] of Object.entries(d)) for (const p of list) console.log(`  ${word}\t${p}`);
};

const source = (tree, at) => {
  fs.mkdirSync(at, { recursive: true });
  lay(at, tree);
  const git = (...a) => run("git", ["-c", "user.name=made-up", "-c", "user.email=made-up@example.com", "-c", "core.autocrlf=false", ...a], at);
  git("init", "--quiet");
  git("add", "--all", "--force");
  git("commit", "--quiet", "--message", "made up");
  git("tag", "--annotate", "v1.0.0", "--message", "made up");
};

const project = (at) => {
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, "package.json"), '{"name":"project","version":"0.0.0","private":true}\n');
};

if (process.argv.includes("--self")) {
  const a = path.join(dir, "a"), b = path.join(dir, "b");
  const tree = { ...files, ...shapes["plain package.json"] };
  lay(a, tree);
  lay(b, tree);
  say("copy", compare(listing(a), listing(b)));
  fs.unlinkSync(path.join(b, "rules.jsonl"));
  fs.writeFileSync(path.join(b, "LICENSE"), "made up\r\n");
  fs.writeFileSync(path.join(b, "new.txt"), "x");
  say("one dropped, one changed, one added", compare(listing(a), listing(b)));
} else {
  console.log(`${process.platform} node ${process.version} npm ${run("npm", ["--version"], dir).trim()} pnpm ${run("pnpm", ["--version"], dir).trim()}`);
  let n = 0;
  for (const [shape, extra] of Object.entries(shapes)) {
    const at = path.join(dir, `source-${n++}`);
    source({ ...files, ...extra }, at);
    const want = listing(at);
    const tag = `git+${pathToFileURL(at).href}#v1.0.0`;
    for (const pm of ["npm", "pnpm"]) {
      const add = pm === "npm" ? ["install", "--ignore-scripts", "--no-audit", "--no-fund"] : ["add", "--ignore-scripts"];
      const ways = {
        "git tag": () => tag,
        "packed archive": () => {
          const out = path.join(dir, `pack-${n++}`);
          fs.mkdirSync(out);
          run(pm, ["pack", "--pack-destination", out], at);
          return path.join(out, fs.readdirSync(out).find((f) => f.endsWith(".tgz")));
        },
      };
      for (const [way, from] of Object.entries(ways)) {
        const title = `${shape} | ${pm} | ${way}`;
        const to = path.join(dir, `project-${n++}`);
        project(to);
        try {
          run(pm, [...add, from()], to);
          const got = fs.realpathSync(path.join(to, "node_modules", name));
          say(title, compare(want, listing(got)));
          if (process.platform !== "win32" && fs.existsSync(path.join(got, executable))) console.log(`  mode\t${executable}\t${(fs.statSync(path.join(got, executable)).mode & 0o777).toString(8)}`);
        } catch (e) {
          console.log(`\n${title}: NOT INSTALLED\n${String(e.stderr || e.stdout || e.message).slice(0, 1500)}`);
          process.exitCode = 1;
        }
      }
    }
  }

  // The words a page gives, for a public tag and for this run's own commit. A
  // tag with no package.json may be refused: that is an answer too.
  const repo = process.env.PACKED_REPO;
  for (const [what, ref, sha] of [["public tag", process.env.PACKED_TAG, false], ["this commit", process.env.PACKED_SHA, true]]) {
    const at = path.join(dir, `clone-${n++}`);
    fs.mkdirSync(at);
    const git = (...a) => run("git", ["-c", "core.autocrlf=false", "-c", "core.eol=lf", ...a], at);
    git("init", "--quiet");
    git("fetch", "--quiet", "--depth", "1", `https://github.com/${repo}`, sha ? ref : `refs/tags/${ref}`);
    git("checkout", "--quiet", "--detach", "FETCH_HEAD");
    const want = listing(at);
    for (const pm of ["npm", "pnpm"]) {
      const title = `github:${repo}#${ref} (${what}, ${want.size} files) | ${pm}`;
      const to = path.join(dir, `project-${n++}`);
      project(to);
      try {
        run(pm, [...(pm === "npm" ? ["install", "--ignore-scripts", "--no-audit", "--no-fund"] : ["add", "--ignore-scripts"]), `github:${repo}#${ref}`], to);
        const deps = Object.keys(JSON.parse(fs.readFileSync(path.join(to, "package.json"), "utf8")).dependencies ?? {});
        say(`${title} as ${deps.join(", ")}`, compare(want, listing(fs.realpathSync(path.join(to, "node_modules", deps[0])))));
      } catch (e) {
        console.log(`\n${title}: NOT INSTALLED\n${String(e.stderr || e.stdout || e.message).slice(0, 1500)}`);
      }
    }
  }
}
