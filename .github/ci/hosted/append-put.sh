# dynamodb.writes.4 in the code of an append-only table: a put not guarded by attribute_not_exists is refused
#. The rule is active; no status moves. Run with bash from the root of the repository. "add" writes
# the entry and its pair. "promote" writes the decision and runs only after the hosted run has proved the pair. It
# stops at the first thing that isn't as expected.
set -euo pipefail

add() {
if grep -qF '"entry":"dynamodb-writes-4-append-put"' rulebook/data/dynamodb/rules/writes.jsonl; then echo 'The entry is there already.' >&2; exit 1; fi
[ ! -e rulebook/pairs/dynamodb.writes.4/3 ] || { echo 'dynamodb.writes.4 has a pair 3 already.' >&2; exit 1; }

node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const book = 'rulebook/data/dynamodb/rules/writes.jsonl';
const lines = fs.readFileSync(book, 'utf8').split('\n').filter(Boolean);
const at = lines.findIndex((l) => JSON.parse(l).id === 'dynamodb.writes.4');
assert.ok(at >= 0);
const rule = JSON.parse(lines[at]);
assert.equal(JSON.stringify(rule), lines[at], 'the line has another form');
assert.equal(rule.status, 'active');
assert.deepEqual(rule.pairs.map((p) => p.number), [1, 2]);
rule.bindings.push({
  tool: 'ast-grep',
  target: 'source',
  entry: 'dynamodb-writes-4-append-put',
  value: {
    kind: 'new_expression',
    all: [{ has: { field: 'constructor', regex: '(^|\\.)(PutCommand|PutItemCommand)$' } }],
    not: { has: { field: 'arguments', has: { kind: 'object', has: { kind: 'pair', all: [
      { has: { field: 'key', regex: '^["\']?ConditionExpression["\']?$' } },
      { has: { field: 'value', regex: 'attribute_not_exists' } },
    ] } } } },
  },
  severity: 'error',
  rung: 1,
  run_point: 'commit',
  pair: 3,
  pair_path: 'src/sign-ins/record.ts',
  misses: 'Reads a put command in the folders or files the project names as the code of an append-only table. attribute_not_exists has to be written in the call, so a condition held in a variable or spread in is refused, and so is a put whose whole input is held in a variable, even one that carries the condition. Which attribute it names, a condition that widens it with OR, and the document client\'s put method are not checked.',
  fills: { '/files/0': 'append-only-code' },
  options: {
    files: [null],
    language: 'typescript',
    message: 'dynamodb.writes.4: a put to an append-only table writes only if the item is absent; write attribute_not_exists in the call (rulebook data/dynamodb, writes)',
    ignores: ['**/*.{test,spec}.{ts,mts,cts}', '**/{test,tests,__tests__}/**'],
  },
});
rule.pairs.push({ number: 3, target: 'source' });
const unread = 'a command built from a variable aren\'t read.';
assert.ok(rule.reasoning.cons[0].endsWith(unread), 'cons line 1 has another end');
rule.reasoning.cons[0] = rule.reasoning.cons[0].replace(unread, 'a command built from a variable aren\'t read, except that in append-only code a put whose whole input is held in a variable is refused, whatever the variable holds.');
rule.reasoning.definition += ' In the code of an append-only table every put is an insert-if-absent.';
for (const [was, is] of [
  ['Test files are read too.', 'The check of a bare put reads test files too; the checks of a read then a put and of append-only code leave them out.'],
  ['The check warns and does not fail: it reports a plain overwrite that is meant.', 'The checks of a bare put and of a read then a put warn and do not fail, as a plain overwrite may be meant; in the code a project names as append-only, an unguarded put fails.'],
]) {
  const i = rule.reasoning.cons.indexOf(was);
  assert.ok(i >= 0, 'not a cons line: ' + was);
  rule.reasoning.cons[i] = is;
}
assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
lines[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
fs.writeFileSync(book, lines.map((l) => l + '\n').join(''));
JS

# The pair
d=rulebook/pairs/dynamodb.writes.4/3
mkdir -p "$d"
head='import { PutCommand } from "@aws-sdk/lib-dynamodb";\n'
printf "${head}export const record = (event: object) =>\n  new PutCommand({ TableName: \"sign-ins\", Item: event });\n" >"$d/bad.ts"
printf "${head}export const record = (event: object) =>\n  new PutCommand({\n    TableName: \"sign-ins\",\n    Item: event,\n    ConditionExpression: \"attribute_exists(pk)\",\n  });\n" >"$d/bad-2.ts"
printf "${head}export const record = (event: object) =>\n  new PutCommand({\n    TableName: \"sign-ins\",\n    Item: event,\n    ConditionExpression: \"attribute_not_exists(pk)\",\n  });\n" >"$d/good.ts"

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
grep -qF '"entry":"dynamodb-writes-4-append-put"' rulebook/data/dynamodb/rules/writes.jsonl || { echo 'The entry is not there: run add first.' >&2; exit 1; }
gragas decision new --slug decide-append-only-put --title 'A put in append-only code is an insert-if-absent' \
  --text 'dynamodb.writes.4 refuses, in the code a project names as writing an append-only table, a put with no attribute_not_exists in its condition. The hosted run has proved the pair.' \
  --rejected 'Raising the bare-put warning to error everywhere: a plain overwrite is sound outside an append-only table.' --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
