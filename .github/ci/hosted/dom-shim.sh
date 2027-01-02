# web.testing.15: the two package.json shim entries go from warning to error, and pnpm-lock.yaml is read for a shim
# that another package brings in. The rule is active; no status moves. Run with bash from the
# root of the repository. "add" writes the source, the edit and the pair. "promote" writes the decision and runs
# only after the hosted run has proved the pairs. It stops at the first thing that isn't as expected.
set -euo pipefail

add() {
if grep -qF '"entry":"web-testing-15-dom-shim-lock"' rulebook/program/web/rules/testing.jsonl; then echo 'The entry is there already.' >&2; exit 1; fi
[ ! -e rulebook/pairs/web.testing.15/4 ] || { echo 'web.testing.15 has a pair 4 already.' >&2; exit 1; }

gragas source new --slug vitest-browser-why --source-kind vendor-document --title 'Vitest: Why Browser Mode' \
  --locator 'url:https://vitest.dev/guide/browser/why' --apply

node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const book = 'rulebook/program/web/rules/testing.jsonl';
const lines = fs.readFileSync(book, 'utf8').split('\n').filter(Boolean);
const at = lines.findIndex((l) => JSON.parse(l).id === 'web.testing.15');
assert.ok(at >= 0);
const rule = JSON.parse(lines[at]);
assert.equal(JSON.stringify(rule), lines[at], 'the line has another form');
assert.equal(rule.status, 'active');
assert.deepEqual(rule.pairs.map((p) => p.number), [1, 2, 3]);
const named = (entry) => {
  const b = rule.bindings.find((x) => x.entry === entry);
  assert.ok(b, entry);
  return b;
};
for (const entry of ['web-testing-15-dom-shim', 'web-testing-15-dom-shim-dev']) {
  assert.equal(named(entry).severity, 'warning');
  named(entry).severity = 'error';
}
named('web-testing-15-dom-shim-dev').misses = 'Reads shim packages under devDependencies; the other dependency fields are the other entry\'s.';
rule.bindings.push({
  tool: 'ast-grep',
  target: 'source',
  entry: 'web-testing-15-dom-shim-lock',
  value: {
    kind: 'block_mapping_pair',
    has: { field: 'key', regex: "^'?(jsdom|happy-dom|linkedom|global-jsdom|jsdom-global|jest-environment-jsdom|@happy-dom/[^@']+|@jest/environment-jsdom)@[0-9]" },
    inside: { kind: 'block_mapping', inside: { kind: 'block_node', inside: { kind: 'block_mapping_pair', has: { field: 'key', regex: '^packages$' } } } },
  },
  severity: 'error',
  rung: 1,
  run_point: 'commit',
  pair: 4,
  pair_path: 'pnpm-lock.yaml',
  misses: 'Reads the entries under packages in a pnpm lock file, so a shim another package brings in is refused too. A peer dependency that is only named is not. package-lock.json and the lock files of other package managers are not read, so a shim that comes in there only through another package passes.',
  options: {
    files: ['**/pnpm-lock.yaml'],
    language: 'yaml',
    message: 'web.testing.15: the lock file installs a DOM shim; run component tests in a browser engine (rulebook program/web, testing)',
  },
});
rule.pairs.push({ number: 4, target: 'source' });
rule.sources.push({ ref: 'vitest-browser-why', where: 'jsdom and happy-dom only simulate a browser, so a test may pass or fail falsely', backs: 'statement' });
assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
lines[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
fs.writeFileSync(book, lines.map((l) => l + '\n').join(''));
JS

# The pair. The good side names jsdom as a peer a test runner may use, which installs nothing.
d=rulebook/pairs/web.testing.15/4
mkdir -p "$d"
head="lockfileVersion: '9.0'\n\npackages:\n\n"
printf "${head}  jsdom@30.1.3:\n    resolution: {integrity: sha512-example}\n" >"$d/bad.yaml"
printf "${head}  '@happy-dom/global-registrator@20.0.0':\n    resolution: {integrity: sha512-example}\n" >"$d/bad-2.yaml"
printf "${head}  vitest@4.0.0:\n    resolution: {integrity: sha512-example}\n    peerDependencies:\n      jsdom: '*'\n      happy-dom: '*'\n    peerDependenciesMeta:\n      jsdom:\n        optional: true\n" >"$d/good.yaml"

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
grep -qF '"entry":"web-testing-15-dom-shim-lock"' rulebook/program/web/rules/testing.jsonl || { echo 'The entry is not there: run add first.' >&2; exit 1; }
gragas decision new --slug decide-dom-shim-error --title 'A DOM shim fails the check, in the manifest and in the lock file' \
  --text 'web.testing.15 refuses a DOM shim in package.json and in pnpm-lock.yaml as an error. The hosted run has proved the pairs.' \
  --rejected 'Warning on: the statement is a must and the check has no sound use to report.' --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
