# ts.packages.2: the README of a package names what its exports map opens, read by Conftest.
# Run with bash from the root of the repository. "add" writes the new rule as proposed, two policies and their pairs.
# ts.packages.1 stays as it is. "promote" writes the decision and puts the new rule on trial, and runs only after the
# hosted run has proved both pairs. It stops at the first thing that isn't as expected.
set -euo pipefail

# The policies. A part begins the entries that name it, below their package line.
IFS= read -r -d '' POLICIES <<'TEXT' || true
=== part head
# The files the scope names arrive as one document of their text.
files[path] := text if {
	some d in input
	regex.match(`^([A-Za-z]:)?/.*/gragas-text\.json$`, d.path)
	path := d.contents.path
	text := d.contents.contents
}

folder(path) := regex.replace(path, `[^/]*$`, "")

# A published package: a name, a version, an exports map, and not private.
packages[home] := pkg if {
	some path, text in files
	regex.match(`(^|/)package\.json$`, path)
	not regex.match(`(^|/)(node_modules|dist)/`, path)
	pkg := json.unmarshal(text)
	is_string(pkg.name)
	is_string(pkg.version)
	object.get(pkg, "private", false) != true
	pkg.exports != null
	home := folder(path)
}

# The map from subpath to target. A single target, or conditions alone, stand for the package's root.
targets(pkg) := pkg.exports if by_subpath(pkg.exports)

targets(pkg) := {".": pkg.exports} if not by_subpath(pkg.exports)

by_subpath(map) if {
	is_object(map)
	some key, _ in map
	startswith(key, ".")
}

# A target with no file in it, as null is, closes the subpath.
opens(target) if {
	walk(target, [_, leaf])
	is_string(leaf)
}

# The README beside the package, without its comments, which no reader sees.
readme(home) := regex.replace(files[concat("", [home, "README.md"])], `(?s)<!--.*?-->`, " ")

# What stands between quotes or backticks with no space in it.
quoted(text) := {trim(m, "\"'`") | some m in regex.find_n("\"[^\"\\s]+\"|'[^'\\s]+'|`[^`\\s]+`", text, -1)}

# The subpaths a README names, each as the package's name and what follows it.
subpath(pkg, word) := "." if word == pkg.name

subpath(pkg, word) := concat("", [".", substring(word, count(pkg.name), -1)]) if startswith(word, concat("", [pkg.name, "/"]))

named(pkg, text) := {sub | some word in quoted(text); sub := subpath(pkg, word)}

list(subs) := concat(", ", sort(subs))
=== entry ts_packages_2_missing head
open_subpaths(pkg) := {sub | some sub, target in targets(pkg); opens(target)}

deny contains {"msg": sprintf("ts.packages.2: %vREADME.md does not name what the exports of package.json open: %v", [home, list(absent)]), "file": concat("", [home, "README.md"])} if {
	some home, pkg in packages
	absent := open_subpaths(pkg) - named(pkg, readme(home))
	count(absent) > 0
}

deny contains {"msg": sprintf("ts.packages.2: no README.md beside %vpackage.json names what its exports open", [home]), "file": concat("", [home, "package.json"])} if {
	some home, pkg in packages
	count(open_subpaths(pkg)) > 0
	not concat("", [home, "README.md"]) in object.keys(files)
}
=== entry ts_packages_2_extra head
# As Node resolves a subpath: its own key first, then the pattern with the longest start.
exported(pkg, sub) if opens(targets(pkg)[sub])

exported(pkg, sub) if {
	map := targets(pkg)
	not sub in object.keys(map)
	fits := {[count(start), count(key), key] |
		some key, _ in map
		[start, end] := split(key, "*")
		startswith(sub, start)
		endswith(sub, end)
		count(sub) >= count(key)
	}
	opens(map[max(fits)[2]])
}

# A word that stands for any subpath, as <subpath> does.
placeholder(sub) if regex.match(`[<>{}\[\]…]|\.\.\.`, sub)

# The bare name is the package in prose, and inline code may say that its import fails. An import in a code block asks
# for the root.
imported(text) := {trim(regex.replace(m, `^[^"']*`, ""), `"'`) |
	some m in regex.find_n(`\b(?:from|import|require)\s*\(?\s*(?:"[^"\s]+"|'[^'\s]+')`, regex.replace(text, "`[^`\n]*`", " "), -1)
}

asked(pkg, text) := {sub | some sub in named(pkg, text); sub != "."; not placeholder(sub)} | {"." | pkg.name in imported(text)}

deny contains {"msg": sprintf("ts.packages.2: %vREADME.md names what the exports of package.json do not open: %v", [home, list(unknown)]), "file": concat("", [home, "README.md"])} if {
	some home, pkg in packages
	unknown := {sub | some sub in asked(pkg, readme(home)); not exported(pkg, sub)}
	count(unknown) > 0
}
TEXT
export POLICIES

IFS= read -r -d '' DATA <<'TEXT' || true
{
 "mark": {
  "tag": "readme-exports",
  "description": "A project whose package READMEs name every subpath of the exports map, so the rule that holds the two together binds it."
 },
 "globs": [
  "**/package.json",
  "**/README.md",
  "**/.gragas/pin.json"
 ],
 "sources": [
  {
   "kind": "guide",
   "locator": "url:https://github.com/RichardLitt/standard-readme/blob/main/spec.md",
   "source_id": "standard-readme",
   "title": "Standard Readme: the specification",
   "verified": "2027-01-02"
  }
 ],
 "entries": [
  {
   "entry": "ts_packages_2_missing",
   "pair": 1,
   "pair_path": "README.md"
  },
  {
   "entry": "ts_packages_2_extra",
   "pair": 2,
   "pair_path": "README.md"
  }
 ],
 "misses": {
  "ts_packages_2_missing": "A subpath counts only where the README writes it whole, as the package's name and the subpath, between quotes or backticks; a path such as ./button or a link alone does not count. Only the README.md beside the package.json is read, and only for a package with a name, a version and an exports map that is not private. A package.json that does not parse is not judged. What the README says of a subpath, the order, the groups and the source file it names are not checked. A subpath named anywhere in the text counts, a sentence that warns of it too. For a package with a root, the package's bare name counts as the root, in prose as well. A list kept in another file, such as API.md, is red.",
  "ts_packages_2_extra": "A subpath counts only where the README writes it whole, as the package's name and the subpath, between quotes or backticks; a path such as ./button or a link alone does not count. Only the README.md beside the package.json is read, and only for a package with a name, a version and an exports map that is not private. A package.json that does not parse is not judged. What the README says of a subpath, the order, the groups and the source file it names are not checked. The package's bare name is judged only in an import, a from or a require outside inline code, so a sentence that promises a root import is not seen. A word with an ellipsis or with brackets stands for any subpath and is passed over. A code block that shows an import that fails on purpose is red. So is a path between backticks that begins with a folder of the package's own name, such as forms/src/index.ts in the package forms."
 },
 "fresh": {
  "statement": "Name in a package's README every subpath that its exports map opens, and none that the map lacks.",
  "reasoning": {
   "definition": "The exports map is the package's public interface: what it opens can be imported, and nothing else can. The README names each subpath in the form a reader imports it, such as @example/forms/button, between quotes or backticks. A pattern is named as the map writes it, with its star. A subpath whose target is null is closed, and the README does not name it. Where the map opens ./package.json for tools, the README names that too. A package with no root in its map shows no import of the bare name in a code block. The rule binds a project that declares the mark readme-exports.",
   "pros": [
    "A new subpath that the README leaves out is found by nobody, and one that was taken out stays in the README and fails on import.",
    "Both files are in git, so the check needs no build, and the commit that changes the map changes the README too."
   ],
   "cons": [
    "A package with a great many subpaths needs a long list, which a script of the project can write.",
    "Where the mark is declared, the policies end the run red while the rule is on trial too, since the tool has no softer level for a policy that refuses."
   ]
  },
  "sources": [
   {
    "ref": "standard-readme",
    "where": "API: describe exported functions and objects",
    "backs": "statement"
   },
   {
    "ref": "nodejs-docs",
    "where": "packages, package entry points: exports lets module authors clearly define the public interface for their package; a null target closes a subpath",
    "backs": "statement"
   }
  ]
 }
}
TEXT
export DATA

# rows check | rows source | rows rest: every mode works its change out first, and stops before it writes anything when
# one thing isn't as expected. "source" writes the one source the command below asks for.
rows() {
node - "$1" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const mode = process.argv[2];
const ID = 'ts.packages.2';
const files = new Map();
const read = (path) => files.get(path) ?? fs.readFileSync(path, 'utf8');
const rowsOf = (file) => read('rulebook/' + file).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const append = (file, rows, key) => {
  const held = rowsOf(file);
  for (const row of rows) assert.ok(!held.some((h) => h[key] === row[key]), file + ' holds ' + row[key]);
  files.set('rulebook/' + file, read('rulebook/' + file) + rows.map((r) => JSON.stringify(r) + '\n').join(''));
};
const data = JSON.parse(process.env.DATA);

// The tool this needs is locked, and the source it does not write is there.
const lock = JSON.parse(read('plugins/lock.json'));
assert.ok(lock.plugins.some((p) => p.name === 'conftest' && p.version === '5.0.0'), 'plugins/lock.json holds no conftest 5.0.0');
assert.ok(read('tools.yaml').includes('\n  conftest@5.0.0: '), 'tools.yaml has no line for conftest 5.0.0');
assert.ok(rowsOf('tools.jsonl').some((r) => r.tool_id === 'conftest'), 'tools.jsonl has no conftest');
assert.ok(rowsOf('sources.jsonl').some((r) => r.source_id === 'nodejs-docs'), 'sources.jsonl has no nodejs-docs');

// The policies, each with the part it names.
const parts = {};
const regos = {};
for (const block of process.env.POLICIES.split(/^=== /m).slice(1)) {
  const [, kind, name, uses, body] = block.match(/^(part|entry) (\w+)((?: \w+)*)\n([\s\S]*)$/);
  if (kind === 'part') parts[name] = body;
  else regos[name] = ['package gragas.' + name + '\n', ...uses.split(' ').filter(Boolean).map((p) => { assert.ok(parts[p], p); return parts[p]; }), body].join('\n');
}
assert.deepEqual(Object.keys(regos).sort(), data.entries.map((e) => e.entry).sort());
assert.deepEqual(Object.keys(data.misses).sort(), data.entries.map((e) => e.entry).sort());

const book = 'rulebook/lang/ts/rules/packages.jsonl';
const lines = read(book).split('\n').filter(Boolean);
const rules = lines.map((l) => JSON.parse(l));
const ruleOf = (id) => rules.find((r) => r.id === id);
assert.equal(ruleOf('ts.packages.1')?.status, 'active', 'ts.packages.1 is not in force');
if (mode === 'rest') {
  assert.equal(ruleOf(ID)?.status, 'proposed', ID + ' is not proposed');
  assert.equal(ruleOf(ID).statement, data.fresh.statement);
  assert.ok(!ruleOf(ID).bindings?.length, ID + ' has a binding');
} else assert.ok(!ruleOf(ID), ID + ' is there already');

if (mode !== 'rest') {
  append('sources.jsonl', data.sources, 'source_id');
} else {
  // The rule has a scope of its own: the files its policies read, and its mark, so it binds a project that declares it.
  const scope = 's-' + (Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2)))) + 1);
  const place = Math.max(0, ...rowsOf('tags.jsonl').filter((t) => t.dimension_id === 'mark').map((t) => t.position)) + 1;
  append('tags.jsonl', [
    { description: data.mark.description, dimension_id: 'mark', name: data.mark.tag, position: place, tag_id: data.mark.tag },
    { description: data.globs.join(' '), dimension_id: 'path', tag_id: 'path.' + scope },
  ], 'tag_id');
  append('tag_matchers.jsonl', data.globs.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + scope })), 'tag_id');
  const words = (list) => list.map((g) => JSON.stringify(g)).join(' ');
  append('scopes.jsonl', [{ description: '[] [' + words(data.globs) + '] [' + words([data.mark.tag]) + ']', scope_id: scope }], 'scope_id');
  append('scope_tags.jsonl', [data.mark.tag, 'path.' + scope].map((tag_id) => ({ is_excluded: false, scope_id: scope, tag_id })), 'scope_id');

  const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
  const rule = ruleOf(ID);
  const bindings = data.entries.map((e) => ({
    tool: 'conftest', target: 'config', entry: e.entry, options: { rego: regos[e.entry], read: 'lines' },
    severity: 'error', rung: 2, run_point: 'commit', pair: e.pair, pair_path: e.pair_path, misses: data.misses[e.entry],
  }));
  Object.assign(rule, {
    files: ['repository'], scopes: [scope], tags: ['lang', 'ts', 'ts.packages', 'subject.libraries-releases'],
    reasoning: data.fresh.reasoning, sources: data.fresh.sources, relations: { relates: ['ts.packages.1', 'docs.samples.2'] },
    pairs: bindings.map((b) => ({ number: b.pair, target: b.target })), bindings,
  });
  assert.deepEqual(rule.pairs.map((p) => p.number), rule.pairs.map((_, i) => i + 1));
  assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
  lines[rules.indexOf(rule)] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
  files.set(book, lines.map((l) => l + '\n').join(''));
}
if (mode !== 'check') for (const [path, text] of files) fs.writeFileSync(path, text);
JS
}

add() {
# Everything is checked before anything is written.
for id in ts.packages.1 docs.samples.2; do
  grep -qxF "$id" rulebook/ids.lock || { echo "$id is not there." >&2; exit 1; }
done
if grep -qxF ts.packages.2 rulebook/ids.lock; then echo 'ts.packages.2 is taken.' >&2; exit 1; fi
[ ! -e rulebook/pairs/ts.packages.2 ] || { echo 'pairs of ts.packages.2 are there already.' >&2; exit 1; }
if grep -qF '"tag_id":"readme-exports"' rulebook/tags.jsonl; then echo 'The mark readme-exports is taken.' >&2; exit 1; fi
rows check

# 1. The source, the new rule by its command, then the rest of the rows
rows source
gragas rule new --concern ts.packages --strength must --source standard-readme --statement "Name in a package's README every subpath that its exports map opens, and none that the map lacks." --apply
grep -qxF ts.packages.2 rulebook/ids.lock
rows rest

# 2. The pairs. Each is a small package with its README.
mkdir -p rulebook/pairs/ts.packages.2/1/bad \
  rulebook/pairs/ts.packages.2/1/good \
  rulebook/pairs/ts.packages.2/2/bad \
  rulebook/pairs/ts.packages.2/2/good
cat > rulebook/pairs/ts.packages.2/1/good/package.json <<'PAIR'
{
  "name": "@example/forms",
  "version": "1.0.0",
  "type": "module",
  "files": [
    "dist"
  ],
  "exports": {
    "./button": {
      "types": "./dist/button/index.d.ts",
      "default": "./dist/button/index.js"
    },
    "./date/field": {
      "types": "./dist/date/field/index.d.ts",
      "default": "./dist/date/field/index.js"
    },
    "./icons/*": "./dist/icons/*.js",
    "./icons/internal/*": null
  }
}
PAIR
cat > rulebook/pairs/ts.packages.2/1/good/README.md <<'PAIR'
# @example/forms

Form parts for the browser. `@example/forms` has no root import: import each part by its own subpath.

```ts
import { Button } from '@example/forms/button';
```

| Import | What it holds |
| --- | --- |
| `@example/forms/button` | A button with a pending state |
| `@example/forms/date/field` | A field for a date |
| `@example/forms/icons/*` | One icon a file, such as `@example/forms/icons/plus` |
PAIR
cat > rulebook/pairs/ts.packages.2/1/bad/package.json <<'PAIR'
{
  "name": "@example/forms",
  "version": "1.0.0",
  "type": "module",
  "files": [
    "dist"
  ],
  "exports": {
    "./button": {
      "types": "./dist/button/index.d.ts",
      "default": "./dist/button/index.js"
    },
    "./date/field": {
      "types": "./dist/date/field/index.d.ts",
      "default": "./dist/date/field/index.js"
    },
    "./icons/*": "./dist/icons/*.js",
    "./icons/internal/*": null
  }
}
PAIR
cat > rulebook/pairs/ts.packages.2/1/bad/README.md <<'PAIR'
# @example/forms

Form parts for the browser. `@example/forms` has no root import: import each part by its own subpath.

```ts
import { Button } from '@example/forms/button';
```

| Import | What it holds |
| --- | --- |
| `@example/forms/button` | A button with a pending state |
| `@example/forms/icons/*` | One icon a file, such as `@example/forms/icons/plus` |
PAIR
cat > rulebook/pairs/ts.packages.2/2/good/package.json <<'PAIR'
{
  "name": "@example/forms",
  "version": "1.0.0",
  "type": "module",
  "files": [
    "dist"
  ],
  "exports": {
    "./button": {
      "types": "./dist/button/index.d.ts",
      "default": "./dist/button/index.js"
    },
    "./date/field": {
      "types": "./dist/date/field/index.d.ts",
      "default": "./dist/date/field/index.js"
    },
    "./icons/*": "./dist/icons/*.js",
    "./icons/internal/*": null
  }
}
PAIR
cat > rulebook/pairs/ts.packages.2/2/good/README.md <<'PAIR'
# @example/forms

Form parts for the browser. `@example/forms` has no root import: import each part by its own subpath.

```ts
import { Button } from '@example/forms/button';
```

| Import | What it holds |
| --- | --- |
| `@example/forms/button` | A button with a pending state |
| `@example/forms/date/field` | A field for a date |
| `@example/forms/icons/*` | One icon a file, such as `@example/forms/icons/plus` |
PAIR
cat > rulebook/pairs/ts.packages.2/2/bad/package.json <<'PAIR'
{
  "name": "@example/forms",
  "version": "1.0.0",
  "type": "module",
  "files": [
    "dist"
  ],
  "exports": {
    "./button": {
      "types": "./dist/button/index.d.ts",
      "default": "./dist/button/index.js"
    },
    "./date/field": {
      "types": "./dist/date/field/index.d.ts",
      "default": "./dist/date/field/index.js"
    },
    "./icons/*": "./dist/icons/*.js",
    "./icons/internal/*": null
  }
}
PAIR
cat > rulebook/pairs/ts.packages.2/2/bad/README.md <<'PAIR'
# @example/forms

Form parts for the browser. `@example/forms` has no root import: import each part by its own subpath.

```ts
import { Button } from '@example/forms/button';
```

| Import | What it holds |
| --- | --- |
| `@example/forms/button` | A button with a pending state |
| `@example/forms/date/field` | A field for a date |
| `@example/forms/icons/*` | One icon a file, such as `@example/forms/icons/plus` |
| `@example/forms/slider` | A slider with two ends |
PAIR
sha256sum -c - <<'SUMS'
62495f36221eae35691660a8901b325865613e45ed777d422f97a26107eaaa1e  rulebook/pairs/ts.packages.2/1/good/package.json
7e6a124515e9a923d223d17af599bb31b026fdb4941024d695fe8fd0c3f9a283  rulebook/pairs/ts.packages.2/1/good/README.md
62495f36221eae35691660a8901b325865613e45ed777d422f97a26107eaaa1e  rulebook/pairs/ts.packages.2/1/bad/package.json
2eebaa229a9e5356fc90861e448053118f7f00f0cc1d2a9d0949e923087d3248  rulebook/pairs/ts.packages.2/1/bad/README.md
62495f36221eae35691660a8901b325865613e45ed777d422f97a26107eaaa1e  rulebook/pairs/ts.packages.2/2/good/package.json
7e6a124515e9a923d223d17af599bb31b026fdb4941024d695fe8fd0c3f9a283  rulebook/pairs/ts.packages.2/2/good/README.md
62495f36221eae35691660a8901b325865613e45ed777d422f97a26107eaaa1e  rulebook/pairs/ts.packages.2/2/bad/package.json
48d974eb35dd1910623f58520b72c6b8444793b37270494a9bc80ef6eb6a3fc6  rulebook/pairs/ts.packages.2/2/bad/README.md
SUMS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
grep -F '"id":"ts.packages.2"' rulebook/lang/ts/rules/packages.jsonl | grep -qF '"status":"proposed"' || { echo 'ts.packages.2 is not proposed: run add first.' >&2; exit 1; }
if grep -qF '"decision_id":"decide-trial-ts-packages-2"' rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
cat >> rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["ts.packages.2"],"cited_sources":["standard-readme","nodejs-docs"],"decided_on":"2027-01-02","decision_id":"decide-trial-ts-packages-2","position":null,"rejected":["A line in ts.packages.1: that rule is in force for every library, and this asks more of a project than it does.","Comparing the README with a generated table: the form of the table is the business of each project, and the names are what a reader imports."],"text":"Two Conftest policies hold the README of a published package to its exports map, in a project that declares the mark readme-exports: one for a subpath the README leaves out, one for a subpath the map does not open. Each has a pair, which the hosted run has proved.","title":"ts.packages.2 enters trial","who":"hand edit"}
ROW
gragas rule promote ts.packages.2 --decision decide-trial-ts-packages-2 --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
