# One rule in postgres.migrations: a drop or a rename that the SQL lint lets past has its plan in the migration file.
# Run with bash from the root of the repository, in any order among the files beside it. "add" writes the rule,
# proposed, with its mark, its scope, its sources and its pair. "promote" moves it to trial, and runs only after the hosted run
# has proved the pair. It stops at the first thing that isn't as expected.
set -euo pipefail

statement='Write the plan, what stays compatible, the rollback and the verification into the migration file itself where a drop or a rename stands under a squawk-ignore comment, in a DO block or in a function body, and never ignore such a rule for a whole file.'
mark=migration-plans

id_of() {
  node -e 'const fs = require("node:fs");
const rows = fs.readFileSync("rulebook/data/postgres/rules/migrations.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const found = rows.filter((r) => r.statement === process.argv[1]);
if (found.length !== 1) { console.error("not there once: " + process.argv[1]); process.exit(1); }
console.log(found[0].id);' "$1"
}

add() {
# Nothing is written where the rule, its mark or one of its sources is there already.
if grep -qF "$statement" rulebook/data/postgres/rules/migrations.jsonl; then echo 'The rule is there already.' >&2; exit 1; fi
for source in gitlab-database-review squawk-ignore-comments; do
  if grep -qF "\"source_id\":\"$source\"" rulebook/sources.jsonl; then echo "The source $source is there already." >&2; exit 1; fi
done
if grep -qF "\"tag_id\":\"$mark\"" rulebook/tags.jsonl; then echo "$mark is taken." >&2; exit 1; fi

# 1. The sources, the mark and its scope: SQL files, in a project that declares the mark
cat >> rulebook/sources.jsonl <<'ROWS'
{"kind":"guide","locator":"url:https://docs.gitlab.com/development/database_review/","source_id":"gitlab-database-review","title":"GitLab: Database review guidelines, a migration comes with its rollback or a description of it, and with how lost data is recovered","verified":"2027-01-02"}
{"kind":"vendor-document","locator":"url:https://squawkhq.com/docs/cli","source_id":"squawk-ignore-comments","title":"Squawk: Disabling rules via comments, for a statement and for a whole file","verified":"2027-01-02"}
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
append('tags.jsonl', { description: 'A project that writes the plan of a drop or a rename into the migration file, so the rule that reads those plans binds it.', dimension_id: 'mark', name: mark, position: place + 1, tag_id: mark }, 'tag_id');
const id = 's-' + (Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2)))) + 1);
append('tags.jsonl', { description: '**/*.sql', dimension_id: 'path', tag_id: 'path.' + id }, 'tag_id');
append('tag_matchers.jsonl', { matcher_kind: 'path', pattern: '**/*.sql', tag_id: 'path.' + id }, 'tag_id');
append('scopes.jsonl', { description: '[] ["**/*.sql"] [' + JSON.stringify(mark) + ']', scope_id: id }, 'scope_id');
assert.ok(!rowsOf('scope_tags.jsonl').some((held) => held.scope_id === id), id);
for (const tag_id of [mark, 'path.' + id]) fs.appendFileSync('rulebook/scope_tags.jsonl', JSON.stringify({ is_excluded: false, scope_id: id, tag_id }) + '\n');
console.log(id);
JS
)

# 2. The rule
gragas rule new --concern postgres.migrations --statement "$statement" --strength must --source gitlab-database-review --apply
id=$(id_of "$statement")
echo "the rule: $id, its mark: $mark, its scope: $scope"

# 3. The pair
dir="rulebook/pairs/$id/1"
mkdir -p "$dir"
cat > "$dir/good.sql" <<'PAIR'
-- squawk-ignore-file prefer-robust-stmts
-- plan: drop the old parcels table, empty since release 41
-- compatibility: release 41 and later read parcels_by_day alone
-- rollback: create the table again from 0003_parcels.sql and copy parcels_by_day back
-- verification: no query names parcels, and the row counts of both tables were compared
SET lock_timeout = '1s';
SET statement_timeout = '5s';
-- squawk-ignore ban-drop-table
DROP TABLE parcels;
DO $$
BEGIN
  ALTER TABLE parcels_by_day DROP COLUMN old_weight;
END $$;
CREATE FUNCTION tidy_parcels() RETURNS void LANGUAGE plpgsql AS $tidy$
BEGIN
  ALTER TABLE parcels_by_day RENAME COLUMN kilos TO weight;
END $tidy$;
PAIR
cat > "$dir/bad.sql" <<'PAIR'
SET lock_timeout = '1s';
SET statement_timeout = '5s';
-- squawk-ignore ban-drop-table
DROP TABLE parcels;
PAIR
cat > "$dir/bad-2.sql" <<'PAIR'
-- plan: drop the old parcels table, empty since release 41
-- compatibility: release 41 and later read parcels_by_day alone
-- verification: no query names parcels, and the row counts of both tables were compared
SET lock_timeout = '1s';
SET statement_timeout = '5s';
-- squawk-ignore ban-drop-table
DROP TABLE parcels;
PAIR
cat > "$dir/bad-3.sql" <<'PAIR'
-- plan: drop the old parcels table, empty since release 41
-- compatibility: release 41 and later read parcels_by_day alone
-- rollback: create the table again from 0003_parcels.sql and copy parcels_by_day back
-- verification:
SET lock_timeout = '1s';
SET statement_timeout = '5s';
-- squawk-ignore ban-drop-table
DROP TABLE parcels;
PAIR
cat > "$dir/bad-4.sql" <<'PAIR'
SET lock_timeout = '1s';
SET statement_timeout = '5s';
DO $$
BEGIN
  ALTER TABLE parcels_by_day DROP COLUMN old_weight;
END $$;
PAIR
cat > "$dir/bad-5.sql" <<'PAIR'
SET lock_timeout = '1s';
SET statement_timeout = '5s';
CREATE FUNCTION tidy_parcels() RETURNS void LANGUAGE plpgsql AS $tidy$
BEGIN
  ALTER TABLE parcels_by_day RENAME COLUMN kilos TO weight;
END $tidy$;
PAIR
cat > "$dir/bad-6.sql" <<'PAIR'
-- squawk-ignore-file
-- plan: drop the old parcels table, empty since release 41
-- compatibility: release 41 and later read parcels_by_day alone
-- rollback: create the table again from 0003_parcels.sql and copy parcels_by_day back
-- verification: no query names parcels, and the row counts of both tables were compared
SET lock_timeout = '1s';
SET statement_timeout = '5s';
DROP TABLE parcels;
PAIR
cat > "$dir/bad-7.sql" <<'PAIR'
-- squawk-ignore-file prefer-robust-stmts, renaming-table
-- plan: drop the old parcels table, empty since release 41
-- compatibility: release 41 and later read parcels_by_day alone
-- rollback: create the table again from 0003_parcels.sql and copy parcels_by_day back
-- verification: no query names parcels, and the row counts of both tables were compared
SET lock_timeout = '1s';
SET statement_timeout = '5s';
ALTER TABLE parcels RENAME TO parcels_old;
PAIR
cat > "$dir/bad-8.sql" <<'PAIR'
-- squawk-ignore-file -- old dump
-- plan: drop the old parcels table, empty since release 41
-- compatibility: release 41 and later read parcels_by_day alone
-- rollback: create the table again from 0003_parcels.sql and copy parcels_by_day back
-- verification: no query names parcels, and the row counts of both tables were compared
SET lock_timeout = '1s';
SET statement_timeout = '5s';
DROP TABLE parcels;
PAIR
sha256sum -c - <<SUMS
0cc2d29be0caccaee24537d0f2a6cc4663dc02f554d85bf5bd3765ea06577e05  $dir/good.sql
fe54007dd499edada16f53385ba7ea1e5c070bf7ba5f0f5528baa6b60a5f90a1  $dir/bad.sql
2be0a7fb6f7581c664c4b4e9e11ec1983817d142621853bbed94bf7c161c4865  $dir/bad-2.sql
8e10d8090a3f0e4986eae9d9e7c19501b5723df6af1f749ebb19cc4388830376  $dir/bad-3.sql
830730f27495e314bd3526ded72043dbc91bf5cb1eeabef92d43757dad4ab07c  $dir/bad-4.sql
88d07235992dcdeb7c2120e2085498b025182921e41c662f2523dbeafc6ee1c1  $dir/bad-5.sql
063b78c7418afaac819f283faca8ce80ab2796238780744527869df79901eed0  $dir/bad-6.sql
56c4410d9c105eac552990f6ea7b4149af3e0d56a5219296e90a38f0981f1f3b  $dir/bad-7.sql
6894d2403c83a937416af9fe0ab6ae18bbc0f80371f6dd2837a028aa49ce5951  $dir/bad-8.sql
SUMS

# 4. The fields of the line that the command does not write
policy=$(mktemp)
cat > "$policy" <<'REGO'
package gragas.__KEY___plan

# Squawk's rules for a drop or a rename. An ignore comment for one of them needs the plan.
steps := {"ban-drop-table", "ban-drop-column", "ban-drop-schema", "ban-drop-database", "renaming-column", "renaming-table"}

# The SQL files as text.
files contains file if {
	some item in input
	regex.match(`^([A-Za-z]:)?/.*/gragas-text\.json$`, item.path)
	file := item.contents
	regex.match(`(?i)\.sql$`, file.path)
}

texts[file.path] := file.contents if {
	some file in files
	is_string(file.contents)
}

# The plan: from the first "-- plan:" line through the comment lines behind it. Blank lines don't end it.
plan(text) := array.slice(all, from, to) if {
	all := split(text, "\n")
	from := min([i | some i, line in all; regex.match(`(?i)^\s*--\s*plan:`, line)])
	to := min(array.concat([count(all)], [i | some i, line in all; i > from; trim_space(line) != ""; not regex.match(`^\s*--`, line)]))
}

# What the plan does not say: a part with no line, or with a line that has no word behind its name.
gaps(text) := [part |
	some part in ["plan", "compatibility", "rollback", "verification"]
	not says(text, part)
]

says(text, part) if {
	told := [found[0][1] |
		some line in plan(text)
		found := regex.find_all_string_submatch_n(sprintf(`(?i)^\s*--\s*%v:(.*)`, [part]), line, 1)
		count(found) == 1
	]
	count(told) != 0
	every words in told {
		regex.match(`\pL`, words)
	}
}

# Each ignore comment: what stands behind it, to the end of its line or of its block comment. The file is searched as
# text, so one that Squawk does not obey counts too.
ignores contains {"file": path, "line": line, "whole": whole, "rest": rest} if {
	some path, text in texts
	parts := split(text, "squawk-ignore")
	some i, part in parts
	i > 0
	line := count(split(concat("", array.slice(parts, 0, i)), "\n"))
	whole := startswith(part, "-file")
	rest := behind(parts[i - 1], trim_prefix(part, "-file"))
}

behind(before, part) := regex.replace(split(part, "*/")[0], `\s+`, " ") if regex.match(`/\*[\s\p{Z}]*$`, before)

behind(before, part) := split(part, "\n")[0] if not regex.match(`/\*[\s\p{Z}]*$`, before)

named(ignore) := sort([step | some step in steps; contains(ignore.rest, step)])

# The start of every token that can hide a dollar sign, and every dollar-quoted text with the tags this file has.
tokens(text) := regex.find_n(concat("|", array.concat([
	`--[^\n\r]*`,
	`/\*(?s:(?:/\*.*?\*/|.)*?)(?:\*/|\z)`,
	`[eE]'(?s:[^'\\]|\\.|'')*(?:'|\z)`,
	`'(?:[^']|'')*(?:'|\z)`,
	`"[^"]*(?:"|\z)`,
	`[\pL_][\pL\pN_$]*`,
], [sprintf(`%v(?s:.*?)(?:%v|\z)`, [tag, tag]) |
	some found in {t | some t in regex.find_n(`\$(?:[\pL_][\pL\pN_]*)?\$`, text, -1)}
	tag := replace(found, "$", `\$`)
])), text, -1)

# The statements of a dollar-quoted text, without their comments and strings.
statements contains {"file": path, "code": code} if {
	some path, text in texts
	contains(text, "$")
	some token in tokens(text)
	startswith(token, "$")
	blank := regex.replace(token, `("[^"]*")|--[^\n\r]*|/\*(?s:.*?)(?:\*/|\z)|\b[eE]'(?s:[^'\\]|\\.|'')*(?:'|\z)|'(?:[^']|'')*(?:'|\z)`, "$1 ")
	some code in split(blank, ";")
}

hidden contains {"file": s.file, "what": "DROP TABLE"} if {
	some s in statements
	regex.match(`(?i)\bdrop\s+table\b`, s.code)
}

hidden contains {"file": s.file, "what": "DROP COLUMN"} if {
	some s in statements
	some word in altered(s.code, "drop")
	not word in {"constraint", "default", "not", "identity", "expression"}
}

hidden contains {"file": s.file, "what": "RENAME"} if {
	some s in statements
	some word in altered(s.code, "rename")
	word != "constraint"
}

# The words behind each "drop" or "rename" of an ALTER TABLE.
altered(code, verb) := {lower(found[1]) |
	parts := regex.split(`(?i)\balter\s+table\b`, code)
	some found in regex.find_all_string_submatch_n(sprintf(`(?i)\b%v\s+("|[\pL\pN_]+)`, [verb]), concat(" ", array.slice(parts, 1, count(parts))), -1)
}

ask := "write -- plan:, -- compatibility:, -- rollback: and -- verification: with words behind each, in one block of comment lines"

deny contains {"msg": sprintf("__ID__: %v line %v lets a %v pass Squawk, and the file's plan lacks %v: %v", [ignore.file, ignore.line, concat(" and a ", named(ignore)), concat(", ", missing), ask]), "file": ignore.file} if {
	some ignore in ignores
	count(named(ignore)) != 0
	missing := gaps(texts[ignore.file])
	count(missing) != 0
}

deny contains {"msg": sprintf("__ID__: %v has a %v in a dollar-quoted text, where Squawk does not look, and the file's plan lacks %v: %v", [step.file, step.what, concat(", ", missing), ask]), "file": step.file} if {
	some step in hidden
	missing := gaps(texts[step.file])
	count(missing) != 0
}

deny contains {"msg": sprintf("__ID__: %v line %v ignores a drop or a rename in the whole file: name the rule on the line above each statement instead", [ignore.file, ignore.line]), "file": ignore.file} if {
	some ignore in ignores
	ignore.whole
	lifts(ignore)
}

lifts(ignore) if count(named(ignore)) != 0

# Squawk reads the names up to the next --. What stands behind it is a remark, and no name.
lifts(ignore) if not regex.match(`^[^\n\r]*[\pL\pN]`, split(ignore.rest, "--")[0])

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
const path = 'rulebook/data/postgres/rules/migrations.jsonl';
const rows = fs.readFileSync(path, 'utf8').split('\n').filter(Boolean);
const at = rows.findIndex((l) => JSON.parse(l).id === id);
assert.ok(at >= 0, id);
const rule = JSON.parse(rows[at]);
assert.equal((rule.bindings ?? []).length, 0);
rule.files = ['**/*.sql'];
rule.scopes = [scope];
rule.tags = ['data', 'postgres', 'postgres.migrations'];
rule.reasoning = {
  definition: 'The plan is one block of comment lines in the same file. It begins with -- plan: and has a line each for -- compatibility:, -- rollback: and -- verification:, with words behind every name: what is done, what stays compatible while it runs, how it is rolled back and how the result is verified. Blank lines may stand in it, a statement ends it. A squawk-ignore comment for a drop or a rename (ban-drop-table, ban-drop-column, ban-drop-schema, ban-drop-database, renaming-column, renaming-table) needs the plan, and so does a DROP TABLE, a DROP COLUMN or a RENAME in a dollar-quoted text. A squawk-ignore-file comment that names one of those rules, or no rule at all, is refused with a plan too.',
  pros: [
    'The one who reviews the migration, or has to undo it at night, finds the way back beside the step and not in another place.',
    'The lint does not read a DO block or a function body, and a comment switches it off, so those are the two ways a drop gets past it unseen.',
  ],
  cons: [
    'Conftest has no warning that lets a run pass, so the rule ends the run red on trial too, where the project declares the mark.',
    'A project that declares the mark and has no .sql file in git ends red as well: the policy found nothing to read.',
    'A migration that landed before the mark is read like a new one. Where landed files are never edited, the project leaves the rule out, with a reason, until those are out of the folder.',
    'Every .sql file is read, not a migrations folder alone: a function in a schema file that drops a table of its own needs the plan as well.',
  ],
};
rule.sources = [
  { ref: 'gitlab-database-review', backs: 'statement' },
  { ref: 'squawk-ignore-comments', backs: 'statement' },
  { ref: 'own-book-rows-third', backs: 'statement' },
];
rule.relations = { relates: ['postgres.migrations.2', 'postgres.migrations.3'] };
rule.pairs = [{ number: 1, target: 'config' }];
const rego = fs.readFileSync(policy, 'utf8').replaceAll('__ID__', id).replaceAll('__KEY__', key);
rule.bindings = [{
  tool: 'conftest',
  target: 'config',
  entry: key + '_plan',
  options: { rego, read: 'lines' },
  severity: 'error',
  rung: 1,
  run_point: 'commit',
  pair: 1,
  pair_path: 'migrations/0008_parcels.sql',
  misses: 'Whether the plan is true is not read, and one plan covers every step in its file. A statement put together as a string, such as EXECUTE with a DROP in single quotes, and a body in single quotes are not seen. In a body only DROP TABLE, DROP COLUMN and RENAME are looked for, not DROP SCHEMA, TRUNCATE or a change of type. An ignore comment for changing-column-type or ban-truncate-cascade needs no plan here. The search knows no SQL grammar: a dollar-quoted text that is no body, such as a COMMENT, is read as one, and a block comment nested more than once can hide the body behind it. A drop outside a dollar-quoted text with no ignore comment is the lint\'s to report. A rule named in the remark behind a second -- counts as ignored, though Squawk does not obey it there. A project without the mark migration-plans isn\'t judged.',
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
const row = {"cited_bindings":[],"cited_rules":[id],"cited_sources":["gitlab-database-review","squawk-ignore-comments","own-book-rows-third"],"decided_on":"2027-01-02",decision_id,"position":null,"rejected":["One more entry on postgres.migrations.2: a rename is postgres.migrations.3's, and a mark in the scope of either would switch the lint off where the mark is missing.","The plan in the pull request or in a document: it is not there when the file is read a year later, and no check sees it.","A SQL parser for the bodies: a body is plain text to PostgreSQL until it runs, and a search for the words finds the steps that matter."],"text":"A drop or a rename that gets past the lint, by an ignore comment or inside a dollar-quoted body, has its plan in the same file, and no such rule is ignored for a whole file. It binds a project that declares its mark. GitLab's guidelines ask each migration for its rollback, and Squawk's page says what its comments switch off; the four names and their place in the file are this book's own demand. It goes to trial once the hosted run has proved its pair.","title":id + " enters trial","who":"hand edit"};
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
