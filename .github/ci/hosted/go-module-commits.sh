# One rule in supply.install: an indirect Go module at a commit gives its reason in go.mod.
# Run with bash from the root of the repository, in any order among the files beside it. "add" writes the rule,
# proposed, with its mark, its scope, its source and its pair. "promote" moves it to trial, and runs only after the hosted run
# has proved the pair. It stops at the first thing that isn't as expected.
set -euo pipefail

statement='Require an indirect Go module at a release, or give the reason for its commit on its line in go.mod, and require the project'"'"'s own modules at a release alone.'
mark=go-module-reasons

id_of() {
  node -e 'const fs = require("node:fs");
const rows = fs.readFileSync("rulebook/base/supply/rules/install.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const found = rows.filter((r) => r.statement === process.argv[1]);
if (found.length !== 1) { console.error("not there once: " + process.argv[1]); process.exit(1); }
console.log(found[0].id);' "$1"
}

add() {
# Nothing is written where the rule, its mark or its source is there already.
if grep -qF "$statement" rulebook/base/supply/rules/install.jsonl; then echo 'The rule is there already.' >&2; exit 1; fi
if grep -qF '"source_id":"go-module-version-numbers"' rulebook/sources.jsonl; then echo 'The source is there already.' >&2; exit 1; fi

if grep -qF "\"tag_id\":\"$mark\"" rulebook/tags.jsonl; then echo "$mark is taken." >&2; exit 1; fi

# 1. The source, the mark and its scope: go.mod files, in a project that declares the mark
cat >> rulebook/sources.jsonl <<'ROWS'
{"kind":"vendor-document","locator":"url:https://go.dev/doc/modules/version-numbers","source_id":"go-module-version-numbers","title":"Go: Module version numbering, what a release, a pre-release and a pseudo-version promise","verified":"2027-01-02"}
ROWS
scope=$(node - "$mark" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const mark = process.argv[2];
const rowsOf = (file) => fs.readFileSync('rulebook/' + file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const append = (file, row, key) => {
  assert.ok(!rowsOf(file).some((held) => held[key] === row[key]), file + ' holds ' + row[key]);
  fs.appendFileSync('rulebook/' + file, JSON.stringify(row) + '\n');
};
// The mark takes the next free place, the scope the next free id, and its files are a path tag of their own.
const place = Math.max(0, ...rowsOf('tags.jsonl').filter((t) => t.dimension_id === 'mark').map((t) => t.position));
append('tags.jsonl', { description: 'A project that says on the line in go.mod why it takes an indirect module at a commit, so the rule that reads those reasons binds it.', dimension_id: 'mark', name: mark, position: place + 1, tag_id: mark }, 'tag_id');
const id = 's-' + (Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2)))) + 1);
append('tags.jsonl', { description: '**/go.mod', dimension_id: 'path', tag_id: 'path.' + id }, 'tag_id');
append('tag_matchers.jsonl', { matcher_kind: 'path', pattern: '**/go.mod', tag_id: 'path.' + id }, 'tag_id');
append('scopes.jsonl', { description: '[] ["**/go.mod"] [' + JSON.stringify(mark) + ']', scope_id: id }, 'scope_id');
assert.ok(!rowsOf('scope_tags.jsonl').some((held) => held.scope_id === id), id);
for (const tag_id of [mark, 'path.' + id]) fs.appendFileSync('rulebook/scope_tags.jsonl', JSON.stringify({ is_excluded: false, scope_id: id, tag_id }) + '\n');
console.log(id);
JS
)

# 2. The rule
gragas rule new --concern supply.install --statement "$statement" --strength must --source go-module-version-numbers --apply
id=$(id_of "$statement")
echo "the rule: $id, its mark: $mark, its scope: $scope"

# 3. The pair
dir="rulebook/pairs/$id/1"
mkdir -p "$dir"
cat > "$dir/good.mod" <<'PAIR'
module example.com/ledger/app

go 1.27.4

require example.org/money v1.4.0

require (
	example.org/rates v0.8.1 // indirect
	example.org/rounding v0.0.0-20270102030405-0123456789ab // indirect; v0.0.0-20270102030405-0123456789ab: its author has made no release
)
PAIR
cat > "$dir/bad.mod" <<'PAIR'
module example.com/ledger/app

go 1.27.4

require example.org/money v1.4.0

require (
	example.org/rates v0.8.1 // indirect
	example.org/rounding v0.0.0-20270102030405-0123456789ab // indirect
)
PAIR
cat > "$dir/bad-2.mod" <<'PAIR'
module example.com/ledger/app

go 1.27.4

require example.org/money v1.4.0

require (
	example.org/rates v0.8.1 // indirect
	example.org/rounding v0.0.0-20270102030405-0123456789ab // indirect; v0.0.0-20261102030405-ba9876543210: its author has made no release
)
PAIR
cat > "$dir/bad-3.mod" <<'PAIR'
module example.com/ledger/app

go 1.27.4

require example.org/money v1.4.0

require (
	example.org/rates v0.8.1 // indirect
	example.com/ledger/rounding v0.0.0-20270102030405-0123456789ab // indirect; v0.0.0-20270102030405-0123456789ab: it has no release yet
)
PAIR
sha256sum -c - <<SUMS
787bf5e60d8c1e4bd1ab7f3d9cd28701fe95e93f7600ca7b65785ba82b7fd5f2  $dir/good.mod
9cb736ba673a2a06b3124937a9748cff95536ae2e40c4120eb76f6aa9cc21e15  $dir/bad.mod
c5f4e405e2219d3d0c4a51d676790b4fefcbaf411e8d1918f3bdd756f41493ed  $dir/bad-2.mod
03e45b7ad6059b015d2197798ddbf5400ee4bd0f4ad355b14b9cf55077a51bac  $dir/bad-3.mod
SUMS

# 4. The fields of the line that the command does not write
policy=$(mktemp)
cat > "$policy" <<'REGO'
package gragas.__KEY___commit

# go.mod as text: each line with its number, without a CR.
files contains file if {
	some item in input
	regex.match(`^([A-Za-z]:)?/.*/gragas-text\.json$`, item.path)
	file := item.contents
	regex.match(`(^|/)go\.mod$`, file.path)
}

lines(file) := [trim_suffix(line, "\r") | some line in split(file.contents, "\n")]

# The words of a line before its comment, without their quotes, and the words of the comment.
words(line) := [trim(word, "\"`") | some word in regex.split(`\s+`, trim_space(split(line, "//")[0])); word != ""]

remark(line) := [word | some word in regex.split(`\s+`, trim_space(substring(line, indexof(line, "//") + 2, -1))); word != ""] if contains(line, "//")

# The word a block of lines begins with, where line i stands in one.
block(all, i) := word if {
	opens := [j | some j, line in all; j < i; regex.match(`^\s*[a-z]+\s*\(\s*(//.*)?$`, line)]
	count(opens) != 0
	from := max(opens)
	every j, line in all {
		not closes(line, j, from, i)
	}
	word := regex.find_n(`[a-z]+`, all[from], 1)[0]
}

closes(line, j, from, i) if {
	j > from
	j < i
	regex.match(`^\s*\)`, line)
}

# What a line says after the directive, in a block of it or on a line of its own.
said(all, i, directive) := words(all[i]) if block(all, i) == directive

said(all, i, directive) := array.slice(found, 1, count(found)) if {
	not block(all, i)
	found := words(all[i])
	found[0] == directive
}

# An indirect require, marked as go reads the mark.
indirect contains {"file": file.path, "line": i + 1, "module": found[0], "version": found[1], "remark": note} if {
	some file in files
	all := lines(file)
	some i, line in all
	found := said(all, i, "require")
	count(found) == 2
	note := remark(line)
	marked(note)
}

marked(note) if note == ["indirect"]

marked(note) if {
	count(note) > 1
	note[0] == "indirect;"
}

# A release, and not the commit that go writes in a version's form.
release(version) if {
	regex.match(`^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$`, version)
	not regex.match(`^v[0-9]+\.(0\.0-|[0-9]+\.[0-9]+-([^+]*\.)?0\.)[0-9]{14}-[A-Za-z0-9]+(\+.*)?$`, version)
}

# "indirect; <version>: <why>": the version stands in it, so a new commit needs its reason again.
explained(need) if {
	count(need.remark) > 2
	need.remark[1] == sprintf("%v:", [need.version])
}

# Where the project's own modules live: the host and owner of its module's path, or the host of a shorter one.
owners(path) := {lower(owner) |
	some file in files
	file.path == path
	all := lines(file)
	some i, _ in all
	parts := split(said(all, i, "module")[0], "/")
	contains(parts[0], ".")
	count(parts) > 1
	owner := concat("/", array.slice(parts, 0, max([1, min([2, count(parts) - 1])])))
}

ours(need) if {
	some owner in owners(need.file)
	startswith(lower(need.module), sprintf("%v/", [owner]))
}

deny contains {"msg": sprintf("__ID__: %v line %v takes %v at the commit %v and does not say why: write // indirect; %v: and the reason", [need.file, need.line, need.module, need.version, need.version]), "file": need.file} if {
	some need in indirect
	not release(need.version)
	not explained(need)
	not ours(need)
}

deny contains {"msg": sprintf("__ID__: %v line %v takes %v, a module of the project's own owner, at the commit %v: release it", [need.file, need.line, need.module, need.version]), "file": need.file} if {
	some need in indirect
	not release(need.version)
	ours(need)
}

# A file that can't be read as text holds nothing the rule can judge.
deny contains {"msg": sprintf("__ID__: %v is not text", [file.path]), "file": file.path} if {
	some file in files
	not is_string(object.get(file, "contents", null))
}
REGO
node - "$id" "$scope" "$policy" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const [id, scope, policy] = process.argv.slice(2);
const key = id.replaceAll('.', '_');
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const path = 'rulebook/base/supply/rules/install.jsonl';
const rows = fs.readFileSync(path, 'utf8').split('\n').filter(Boolean);
const at = rows.findIndex((l) => JSON.parse(l).id === id);
assert.ok(at >= 0, id);
const rule = JSON.parse(rows[at]);
assert.equal((rule.bindings ?? []).length, 0);
rule.files = ['**/go.mod'];
rule.scopes = [scope];
rule.tags = ['base', 'supply', 'supply.install', 'subject.security', 'subject.libraries-releases'];
rule.reasoning = {
  definition: 'An indirect module is a require line with the comment // indirect, as go mod tidy writes it. A pseudo-version names a commit, not a release. The reason stands on the same line, behind the word indirect, after the version it is for: // indirect; <version>: <why>. A new commit so needs its reason again. A module under the host and owner of the go.mod\'s own module path is the project\'s own, and no reason lets its commit pass: release it.',
  pros: ['A commit that nobody released has no changelog and no promise of stability, and it comes in through a module the project did choose, so nobody sees it unless its line says why.'],
  cons: [
    'Conftest has no warning that lets a run pass, so the rule ends the run red on trial too, where the project declares the mark.',
    'A project that declares the mark and has no go.mod in git ends red as well: the policy found nothing to read.',
    'A module whose author makes no releases needs its reason written again at each new commit.',
    'A policy reads no skip of a folder: a go.mod that is to stay out of it leaves the whole rule out, with a reason.',
  ],
};
rule.sources = [
  { ref: 'go-module-version-numbers', backs: 'statement' },
  { ref: 'go-modules-reference', backs: 'statement' },
  { ref: 'own-book-rows-second', backs: 'statement' },
];
rule.relations = { relates: ['supply.install.4'] };
rule.pairs = [{ number: 1, target: 'config' }];
const rego = fs.readFileSync(policy, 'utf8').replaceAll('__ID__', id).replaceAll('__KEY__', key);
rule.bindings = [{
  tool: 'conftest',
  target: 'config',
  entry: key + '_commit',
  options: { rego, read: 'lines' },
  severity: 'error',
  rung: 1,
  run_point: 'commit',
  pair: 1,
  pair_path: 'go.mod',
  misses: 'Only require lines with the comment // indirect. A pre-release, such as v1.2.0-rc.1, passes as a release. A direct require that no file imports and that lacks that comment is not seen here, and supply.install.4 judges only what the code imports. The project\'s own modules under another owner or host pass with a reason like any other. Whether the reason is true is not read. A replace line, go.sum and go.work are not read. A project without the mark go-module-reasons isn\'t judged.',
}];
assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
rows[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
fs.writeFileSync(path, rows.map((l) => l + '\n').join(''));
JS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
id=$(id_of "$statement")
decision="decide-trial-${id//./-}"
if grep -qF "\"decision_id\":\"$decision\"" rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
node - "$id" "$decision" <<'JS'
const fs = require('node:fs');
const [id, decision_id] = process.argv.slice(2);
const row = {"cited_bindings":[],"cited_rules":[id],"cited_sources":["go-module-version-numbers","go-modules-reference","own-book-rows-second"],"decided_on":"2027-01-02",decision_id,"position":null,"rejected":["A list of the let-through modules in a file of its own: it stands away from the line it is about, and go mod tidy does not carry it along.","One more entry on supply.install.4: that rule is about direct dependencies, and a scope for go.mod would narrow its other entries.","A scope of the part go and no mark: on trial the rule would end the run red in every Go project."],"text":"An indirect module at a commit passes only with its reason on its line in go.mod, and the project's own modules pass at a release alone. It binds a project that declares its mark. Go's documents say what a release promises and how the comment // indirect is read; that the reason is written there is this book's own demand. It goes to trial once the hosted run has proved its pair.","title":id + " enters trial","who":"hand edit"};
fs.appendFileSync('rulebook/decisions.jsonl', JSON.stringify(row) + '\n');
JS
gragas rule promote "$id" --decision "$decision" --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
