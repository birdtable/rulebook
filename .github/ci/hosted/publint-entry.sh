# The packed tarball of ts.packages.1: one publint entry, targets, with its pair, and the job that runs the pair.
# Run with bash from the root of the repository, after plugins/lock.json and tools.yaml hold publint 1.0.0. "add"
# writes the entry, its pair and the job's lines. "promote" writes the decision, and runs only after the hosted run
# has shown both sides of the pair: the rule is active already, so its status stays. It stops at the first thing
# that isn't as expected.
set -euo pipefail

add() {
# Everything is checked before anything is written.
grep -qx 'ts\.packages\.1' rulebook/ids.lock || { echo 'ts.packages.1 is not there.' >&2; exit 1; }
jq -e '[.plugins[] | select(.name == "publint") | .version] == ["1.0.0"]' plugins/lock.json >/dev/null || { echo 'plugins/lock.json does not hold publint 1.0.0: lock it first.' >&2; exit 1; }
grep -q '^  publint@1\.0\.0: ' tools.yaml || { echo 'tools.yaml does not pin publint 1.0.0: lock it first.' >&2; exit 1; }
if [ -e rulebook/pairs/ts.packages.1/2 ]; then echo 'ts.packages.1 has a pair 2.' >&2; exit 1; fi

# 1. The tool's row, the rule, the lists and the lock file, each worked out first and written only when all are
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const out = new Map();
const read = (path) => out.get(path) ?? fs.readFileSync(path, 'utf8');
// One place, and no other, holds the old text.
const swap = (path, from, to) => {
  const parts = read(path).split(from);
  assert.equal(parts.length, 2, path + ' holds ' + (parts.length - 1) + ' times: ' + from);
  out.set(path, parts.join(to));
};

// The tool
const tools = read('rulebook/tools.jsonl');
assert.ok(!tools.split('\n').filter(Boolean).some((l) => JSON.parse(l).tool_id === 'publint'), 'tools.jsonl holds publint');
out.set('rulebook/tools.jsonl', tools + JSON.stringify({
  description: 'Reads the packed tarball of a package: each file its package.json names is in it, and the entries are in the form a consumer resolves.',
  hand_written_presets: false,
  parts: ['ts'],
  tool_id: 'publint',
}) + '\n');

// The rule
const book = 'rulebook/lang/ts/rules/packages.jsonl';
const rows = read(book).split('\n').filter(Boolean);
const at = rows.findIndex((l) => JSON.parse(l).id === 'ts.packages.1');
assert.notEqual(at, -1, 'ts.packages.1 is not in ' + book);
const rule = JSON.parse(rows[at]);
assert.equal(JSON.stringify(rule), rows[at], 'the line is in another form');
assert.equal(rule.status, 'active');
assert.equal(rule.statement, "A published package's exports map has one subpath per unit and no root barrel, and every entry resolves in the packed tarball.");
assert.deepEqual(rule.pairs, [{ number: 1, target: 'source' }]);
assert.deepEqual(rule.bindings.map((b) => b.tool + ' ' + b.entry), ['ast-grep ts-packages-1-exports']);
const reword = (text, from, to) => {
  const parts = text.split(from);
  assert.equal(parts.length, 2, 'ts.packages.1 does not hold once: ' + from);
  return parts.join(to);
};
rule.reasoning.definition = reword(rule.reasoning.definition,
  'The check packs the package, installs the tarball into a scratch folder and resolves every subpath for import and for types; a subpath that resolves only in the source tree fails.',
  "The project's build packs the package into `.gragas/pack`, which stays out of git, and the check reads that tarball: each file the package.json names, for import and for types, is in it, so a subpath that resolves only in the source tree fails.");
rule.bindings[0].misses = reword(rule.bindings[0].misses,
  'A library with none of those and no exports, a root barrel under ".", and that every entry resolves in the packed tarball, are not checked.',
  'A library with none of those and no exports, and a root barrel under ".", are not checked.');
rule.pairs.push({ number: 2, target: 'config' });
rule.bindings.push({
  tool: 'publint',
  target: 'config',
  entry: 'targets',
  severity: 'error',
  rung: 1,
  run_point: 'push',
  pair: 2,
  pair_path: 'package.json',
  misses: "Only the pack the project's build left in .gragas/pack, one for each package.json with a name and a version that is not private: each file the package.json names is in it. A root barrel under \".\", a unit with no subpath, whether an entry loads, whether the imports of a types file resolve, and a test, a story or a mock in the pack are not checked. An error of publint's own fails the check too.",
});
rows[at] = JSON.stringify(rule);
out.set(book, rows.map((l) => l + '\n').join(''));

// The job that runs the pair
const other = '.github/ci/prove-other.sh';
swap(other, '# The example pairs of the tools no plugin runs: knip, jscpd, syncpack, stylelint and commitlint from the lock file\n# in other-tools/,',
  '# The example pairs of the tools no plugin runs: knip, jscpd, syncpack, stylelint, commitlint and publint from the lock\n# file in other-tools/,');
swap(other, '# from the event reaches this script.\n',
  '# from the event reaches this script. publint judges a pack through the file gragas builds for a project, so gragas is\n# built here too, and the pack is made here from the side\'s own files.\n');
swap(other, '\tgoreleaser) goreleaser_side "$entry" ;;\n', `\tgoreleaser) goreleaser_side "$entry" ;;
\tpublint)
\t\t# The side is tracked before the pack is made: the built file is red on a pack that git tracks.
\t\tgit init -q -b main .
\t\tgit add -A
\t\tmkdir -p .gragas/pack .gragas/presets/publint
\t\tcp "$root/presets/publint/run.mjs" .gragas/presets/publint/
\t\t{ npm pack --ignore-scripts --pack-destination .gragas/pack &&
\t\t\tln -s "$work/npm/node_modules" node_modules &&
\t\t\tnode .gragas/presets/publint/run.mjs; } >out.txt 2>&1 || code=$?
\t\t[ "$code" != 1 ] || ! grep -q -- "^publint: error $entry in " out.txt || found=yes
\t\t;;
`);
swap(other, '"goreleaser", "changie"))', '"goreleaser", "changie", "publint"))');
swap(other, 'goreleaser | changie) ;;', 'goreleaser | changie | publint) ;;');
swap(other, '\nfailed=0 ran=0 decided=0 reported=0\n', `
# This rulebook keeps no generated preset, so this thrown-away checkout is told to keep them. Only now, so that the
# list is read from the rulebook as committed.
if grep -q -E '^[a-z]+ [^ ]+ publint ' <<<"$list"; then
\tbash .github/ci/prepare.sh now
\tjq '.presets_in_tree = true' rulebook/rulebook.json >"$work/rulebook.json"
\tcp "$work/rulebook.json" rulebook/rulebook.json
\tPATH="\${RUNNER_TEMP:?}/gragas:$PATH"
\tgragas preset --apply
\t[ -s presets/publint/run.mjs ] || { echo "::error::gragas built no presets/publint/run.mjs"; exit 1; }
fi

failed=0 ran=0 decided=0 reported=0
`);
swap('.github/ci/prove.sh', '"goreleaser", "changie"))', '"goreleaser", "changie", "publint"))');
swap('.github/ci/no-findings.txt', '\ngoreleaser\nrulebook-checks\n', '\ngoreleaser\npublint\nrulebook-checks\n');
swap('.github/ci/release-checks.sh', ' knip lychee rulebook-checks ', ' knip lychee publint rulebook-checks ');
swap('.github/workflows/pairs.yml', ' knip, lychee, rulebook-checks, ', ' knip, lychee, publint, rulebook-checks, ');

// publint and the three packages it needs that the lock file lacks, as the public registry gives them
const folder = '.github/ci/other-tools/';
swap(folder + 'package.json', '    "markdownlint-cli2-formatter-json": "0.0.10",\n', '    "markdownlint-cli2-formatter-json": "0.0.10",\n    "publint": "0.3.25",\n');
const lock = JSON.parse(read(folder + 'package-lock.json'));
assert.equal(JSON.stringify(lock, null, 2) + '\n', read(folder + 'package-lock.json'), 'the lock file is in another form');
assert.equal(lock.lockfileVersion, 3);
const sponsor = { url: 'https://bjornlu.com/sponsor' };
const added = {
  'node_modules/@publint/pack': {
    version: '0.1.7',
    resolved: 'https://registry.npmjs.org/@publint/pack/-/pack-0.1.7.tgz',
    integrity: 'sha512-4EDEmvxWtgsCnnVeBvtFIFZtUhPPt1+bA9JrSwU4Sa//6oKtzCSlGGXYJr44OD9aGISymbieJ4mCKHUygUDU+g==',
    license: 'MIT',
    dependencies: { tinyexec: '^1.3.0' },
    engines: { node: '>=18' },
    funding: sponsor,
  },
  'node_modules/mri': {
    version: '1.2.0',
    resolved: 'https://registry.npmjs.org/mri/-/mri-1.2.0.tgz',
    integrity: 'sha512-tzzskb3bG8LvYGFF/mDTpq3jpI6Q9wc3LEmBaghu+DdCssd1FakN7Bc0hVNmEyGq1bq3RgfkCb3cmQLpNPOroA==',
    license: 'MIT',
    engines: { node: '>=4' },
  },
  'node_modules/publint': {
    version: '0.3.25',
    resolved: 'https://registry.npmjs.org/publint/-/publint-0.3.25.tgz',
    integrity: 'sha512-WMMbn/d7JqRlfXQL/JUI4n5skC8cJ5WVr8/wT5mmiYWkUdENkZr1I5rgs2+dQPVRgoJd+JRYtB46MTsuDylw9g==',
    license: 'MIT',
    dependencies: { '@publint/pack': '^0.1.7', 'package-manager-detector': '^1.8.0', picocolors: '^1.1.1', sade: '^1.8.1' },
    bin: { publint: 'src/cli.js' },
    engines: { node: '>=18' },
    funding: sponsor,
  },
  'node_modules/sade': {
    version: '1.8.1',
    resolved: 'https://registry.npmjs.org/sade/-/sade-1.8.1.tgz',
    integrity: 'sha512-xal3CZX1Xlo/k4ApwCFrHVACi9fBqJ7V+mwhBsuf/1IOKbBy098Fex+Wa/5QMubw09pSZ/u8EY8PWgevJsXp1A==',
    license: 'MIT',
    dependencies: { mri: '^1.1.0' },
    engines: { node: '>=6' },
  },
};
// What publint asks for and the lock file holds already
for (const [name, version] of [['picocolors', '1.1.1'], ['package-manager-detector', '1.11.0'], ['tinyexec', '1.6.0']]) {
  assert.equal(lock.packages['node_modules/' + name]?.version, version, name);
}
const keys = Object.keys(lock.packages);
for (const key of Object.keys(added)) {
  assert.ok(!keys.includes(key), 'the lock file holds ' + key);
  const next = keys.findIndex((k) => k !== '' && k.localeCompare(key, 'en') > 0);
  keys.splice(next < 0 ? keys.length : next, 0, key);
}
lock.packages = Object.fromEntries(keys.map((k) => [k, added[k] ?? lock.packages[k]]));
const root = lock.packages[''];
root.dependencies = JSON.parse(read(folder + 'package.json')).dependencies;
out.set(folder + 'package-lock.json', JSON.stringify(lock, null, 2) + '\n');

for (const [path, text] of out) fs.writeFileSync(path, text);
JS

# 2. The pair: in the bad side the types path points into the source, which the tree has and the pack does not
mkdir -p rulebook/pairs/ts.packages.1/2/bad/dist/button rulebook/pairs/ts.packages.1/2/bad/src/button rulebook/pairs/ts.packages.1/2/good/dist/button
cat > rulebook/pairs/ts.packages.1/2/bad/package.json <<'PAIR'
{
  "name": "kit",
  "version": "1.0.0",
  "type": "module",
  "files": ["dist"],
  "exports": {
    "./button": {
      "types": "./src/button/index.ts",
      "default": "./dist/button/index.js"
    }
  }
}
PAIR
cat > rulebook/pairs/ts.packages.1/2/bad/src/button/index.ts <<'PAIR'
export const label = (text: string): string => text.trim();
PAIR
cat > rulebook/pairs/ts.packages.1/2/bad/dist/button/index.js <<'PAIR'
export const label = (text) => text.trim();
PAIR
cat > rulebook/pairs/ts.packages.1/2/good/package.json <<'PAIR'
{
  "name": "kit",
  "version": "1.0.0",
  "type": "module",
  "files": ["dist"],
  "exports": {
    "./button": {
      "types": "./dist/button/index.d.ts",
      "default": "./dist/button/index.js"
    }
  }
}
PAIR
cat > rulebook/pairs/ts.packages.1/2/good/dist/button/index.d.ts <<'PAIR'
export declare const label: (text: string) => string;
PAIR
cat > rulebook/pairs/ts.packages.1/2/good/dist/button/index.js <<'PAIR'
export const label = (text) => text.trim();
PAIR
sha256sum -c - <<'SUMS'
8c6a3404e2e5c6bf051fa0d1f21cf8815524f12a12f41a0d5cd784a48e8e6d65  rulebook/pairs/ts.packages.1/2/bad/package.json
54b36fa1340c72cd7b595aeaa39d4eed1551c5b9119541b248dc0919ec167416  rulebook/pairs/ts.packages.1/2/bad/src/button/index.ts
52cdb1165026709d9537ce3d9a6949620833013dc654a04390c81f1cc1ddb8d8  rulebook/pairs/ts.packages.1/2/bad/dist/button/index.js
da404a097354b9cebec344a210184248345ad818111c96ac69c899fb787a8e6f  rulebook/pairs/ts.packages.1/2/good/package.json
d0d7cbe4cc21d8df56fcfaee7877c76608f6a8d80e6ee0a9f781ffd14e6c6633  rulebook/pairs/ts.packages.1/2/good/dist/button/index.d.ts
52cdb1165026709d9537ce3d9a6949620833013dc654a04390c81f1cc1ddb8d8  rulebook/pairs/ts.packages.1/2/good/dist/button/index.js
SUMS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
grep -qF '"tool":"publint","target":"config","entry":"targets"' rulebook/lang/ts/rules/packages.jsonl || { echo 'The publint entry is not there: run add first.' >&2; exit 1; }
if grep -qF '"decision_id":"decide-ts-packages-1-tarball"' rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
cat >> rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["ts.packages.1"],"cited_sources":["publint"],"decided_on":"2027-01-02","decision_id":"decide-ts-packages-1-tarball","position":null,"rejected":["A check that packs the package itself: it would run the project's own build inside the check.","An install of the tarball into a scratch folder: it needs the network, and the file list of the tarball answers the same question."],"text":"The rule said that every entry resolves in the packed tarball, and nothing read the tarball. publint's entry for the files a package.json names reads it now, at error, from the pack the project's own build leaves. A published library therefore installs publint, makes its pack before the check and keeps that pack out of git. A private package, and one with no name or version, is not judged.","title":"ts.packages.1 reads the packed tarball","who":"hand edit"}
ROW
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
