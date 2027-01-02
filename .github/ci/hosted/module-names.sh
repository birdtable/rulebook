# A new rule beside gates.tracked.2: no two TypeScript files whose names differ only by case or by .ts and .tsx.
# Run with bash from the root of the repository. "add" writes the source, the rule, its scope, one policy and its
# pair. It binds where a project declares the mark module-names, and it fails there. "promote" takes the rule to trial and runs only after the hosted run has proved the pair. It stops at the
# first thing that isn't as expected.
set -euo pipefail

STATEMENT='Give no two TypeScript files in one folder names that differ only by case or by the ending .ts or .tsx.'
export STATEMENT

id_of() {
  node -e 'const fs = require("node:fs");
const rows = fs.readFileSync("rulebook/base/gates/rules/tracked.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const found = rows.filter((r) => r.statement === process.env.STATEMENT);
if (found.length !== 1) { console.error("not there once: the new rule"); process.exit(1); }
console.log(found[0].id);'
}

add() {
if grep -qF "\"statement\":\"$STATEMENT\"" rulebook/base/gates/rules/tracked.jsonl; then echo 'The rule is there already.' >&2; exit 1; fi
if grep -qF '"tag_id":"module-names"' rulebook/tags.jsonl; then echo 'module-names is taken.' >&2; exit 1; fi
grep -q 'conftest@5\.0\.0: ' tools.yaml || { echo 'tools.yaml has no line for conftest 5.0.0.' >&2; exit 1; }

gragas source new --slug typescript-file-extension-substitution --source-kind vendor-document \
  --title 'TypeScript: Modules reference, file extension substitution' \
  --locator 'url:https://www.typescriptlang.org/docs/handbook/modules/reference.html' --apply
gragas rule new --concern gates.tracked --statement "$STATEMENT" --strength must --source typescript-file-extension-substitution --apply
id=$(id_of)
echo "the rule: $id"

node - "$id" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const id = process.argv[2];
const read = (file) => fs.readFileSync('rulebook/' + file, 'utf8');
const rowsOf = (file) => read(file).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const out = new Map();
const append = (file, rows, key) => {
  const held = rowsOf(file);
  for (const row of rows) assert.ok(!held.some((h) => h[key] === row[key]), file + ' holds ' + row[key]);
  out.set(file, read(file) + rows.map((r) => JSON.stringify(r) + '\n').join(''));
};

// The mark, and the scope: the rule binds where a project declares the mark. pin.json is one of the scope's files,
// so a project that declares it and has no TypeScript has a file to name.
const mark = 'module-names';
const globs = ['**/*.ts', '**/*.tsx', '**/.gragas/pin.json'];
const place = Math.max(0, ...rowsOf('tags.jsonl').filter((r) => r.dimension_id === 'mark').map((r) => r.position));
const scope = 's-' + (Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2)))) + 1);
append('tags.jsonl', [
  { description: 'A project that keeps one module name to one TypeScript file, so the rule that refuses two binds it.', dimension_id: 'mark', name: mark, position: place + 1, tag_id: mark },
  { description: globs.join(' '), dimension_id: 'path', tag_id: 'path.' + scope },
], 'tag_id');
append('tag_matchers.jsonl', globs.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + scope })), 'tag_id');
append('scopes.jsonl', [{ description: '[] [' + globs.map((g) => JSON.stringify(g)).join(' ') + '] ["' + mark + '"]', scope_id: scope }], 'scope_id');
append('scope_tags.jsonl', [mark, 'path.' + scope].map((tag_id) => ({ is_excluded: false, scope_id: scope, tag_id })), 'scope_id');

const rego = String.raw`package gragas.gates_tracked_module_names

# The plugin writes the path and the text of every named file into one document.
named[bare] contains path if {
	some item in input
	regex.match(` + '`' + String.raw`^([A-Za-z]:)?/.*/gragas-text\.json$` + '`' + String.raw`, item.path)
	path := item.contents.path
	regex.match(` + '`' + String.raw`\.tsx?$` + '`' + String.raw`, lower(path))
	bare := regex.replace(lower(path), ` + '`' + String.raw`\.tsx?$` + '`' + String.raw`, "")
}

deny contains {"msg": sprintf("__ID__: %v differs from another file only by case or by .ts and .tsx: %v", [path, concat(", ", sort(paths))]), "file": path} if {
	some paths in named
	count(paths) > 1
	some path in paths
}
`.replaceAll('__ID__', id);

const book = 'base/gates/rules/tracked.jsonl';
const lines = read(book).split('\n').filter(Boolean);
const at = lines.findIndex((l) => JSON.parse(l).id === id);
assert.ok(at >= 0, id);
const rule = JSON.parse(lines[at]);
const twin = rowsOf(book).find((r) => r.id === 'gates.tracked.2');
assert.equal((rule.bindings ?? []).length, 0);
assert.equal(rule.status, 'proposed');
rule.files = twin.files;
rule.scopes = [scope];
rule.tags = twin.tags;
rule.reasoning = {
  definition: 'Two tracked .ts or .tsx files whose paths are equal once case is folded and that ending is cut are reported, both of them.',
  pros: [
    'An import without an ending, or one that ends .js, is resolved by trying .ts before .tsx, so the .tsx twin is not what it reaches.',
    'Two names that differ only by case are one file on a case-folding system.',
  ],
  cons: ['A pair that is only ever imported by its full name works, and is refused all the same.', 'A project that declares the mark ends red on such a pair while the rule is still on trial.'],
};
for (const source of rule.sources) {
  if (source.ref === 'typescript-file-extension-substitution') source.where = 'File extension substitution: for ./mod.js the compiler tries mod.ts first and mod.tsx second';
}
rule.pairs = [{ number: 1, target: 'config' }];
rule.bindings = [{
  tool: 'conftest', target: 'config', entry: 'gates_tracked_module_names', options: { rego, read: 'lines' },
  severity: 'error', rung: 2, run_point: 'commit', pair: 1, pair_path: 'src/orders.tsx',
  misses: 'Only .ts and .tsx are read: a .mts, .cts, .js or .jsx twin is not seen, nor a folder beside a file of its name. Git\'s list is read, so a file that git ignores is not.',
}];
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
lines[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
out.set(book, lines.map((l) => l + '\n').join(''));
for (const [file, text] of out) fs.writeFileSync('rulebook/' + file, text);
JS

dir="rulebook/pairs/$id/1"
mkdir -p "$dir/bad/src" "$dir/good/src"
printf 'export const Orders = () => null;\n' | tee "$dir/good/src/orders.tsx" >"$dir/bad/src/orders.tsx"
printf 'export const orders: string[] = [];\n' >"$dir/bad/src/Orders.ts"

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
id=$(id_of)
grep -qF '"entry":"gates_tracked_module_names"' rulebook/base/gates/rules/tracked.jsonl || { echo 'The policy is not there: run add first.' >&2; exit 1; }
gragas decision new --slug decide-trial-module-names --title 'One module name, one file' \
  --text 'Two TypeScript files whose names differ only by case or by .ts and .tsx fail the check where a project declares the mark module-names. The rule goes to trial once the hosted run has proved its pair.' \
  --rejected 'A wider statement on gates.tracked.2: it speaks of case alone, and of every tracked path.' --apply
gragas rule promote "$id" --decision decide-trial-module-names --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
