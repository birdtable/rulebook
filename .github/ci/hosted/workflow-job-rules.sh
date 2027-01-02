# Three workflow rules, and tests.flakes.1 to trial.
# Run with bash from the root of the repository. "add" writes the three rules, proposed, with their pairs.
# "promote" moves them and tests.flakes.1 to trial, and runs only after the hosted run has proved every pair.
# It stops at the first thing that isn't as expected.
set -euo pipefail

timeout_rule='Give every workflow job that runs steps of its own a `timeout-minutes`.'
hash_rule='Put no `#` inside a folded `if:` of a workflow.'
status_rule='Start the `if:` of a job that reads the result of a needed job with `always() && needs.`.'

id_of() {
  node -e 'const fs = require("node:fs");
const rows = fs.readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const found = rows.filter((r) => r.statement === process.argv[2]);
if (found.length !== 1) { console.error("not there once: " + process.argv[2]); process.exit(1); }
console.log(found[0].id);' "$1" "$2"
}
command_file=rulebook/base/gates/rules/command.jsonl
workflows_file=rulebook/base/supply/rules/workflows.jsonl

ids() {
  id1=$(id_of "$command_file" "$timeout_rule")
  id2=$(id_of "$workflows_file" "$hash_rule")
  id3=$(id_of "$workflows_file" "$status_rule")
}

add() {
for statement in "$timeout_rule" "$hash_rule" "$status_rule"; do
  if grep -qF "\"statement\":\"$statement\"" "$command_file" "$workflows_file"; then echo "written already: $statement" >&2; exit 1; fi
done

gragas rule new --concern gates.command --statement "$timeout_rule" --strength must --source own-book-rows-second --apply
gragas rule new --concern supply.workflows --statement "$hash_rule" --strength must --source own-book-rows-second --apply
gragas rule new --concern supply.workflows --statement "$status_rule" --strength should --source own-book-rows-second --apply
ids
echo "the rules: $id1 $id2 $id3"

# The pairs
for id in "$id1" "$id2" "$id3"; do mkdir -p "rulebook/pairs/$id/1"; done
cat > "rulebook/pairs/$id1/1/bad.yml" <<'PAIR'
on: push
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - run: make
PAIR
cat > "rulebook/pairs/$id1/1/good.yml" <<'PAIR'
on: push
jobs:
  build:
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    steps:
      - run: make
  shared:
    uses: ./.github/workflows/shared.yml
PAIR
cat > "rulebook/pairs/$id2/1/bad.yml" <<'PAIR'
on: push
jobs:
  verdict:
    needs: build
    if: >-
      always() && needs.build.result == 'success'
      # only after a build
    runs-on: ubuntu-24.04
PAIR
cat > "rulebook/pairs/$id2/1/good.yml" <<'PAIR'
on: push
jobs:
  verdict:
    needs: build
    # only after a build
    if: >-
      always() && needs.build.result == 'success'
    runs-on: ubuntu-24.04
PAIR
cat > "rulebook/pairs/$id3/1/bad.yml" <<'PAIR'
on: push
jobs:
  verdict:
    needs: build
    if: needs.build.result == 'success'
    runs-on: ubuntu-24.04
PAIR
cat > "rulebook/pairs/$id3/1/good.yml" <<'PAIR'
on: push
jobs:
  verdict:
    needs: build
    if: always() && needs.build.result == 'success'
    runs-on: ubuntu-24.04
PAIR

# The fields of each line that the command does not write
node - "$id1" "$id2" "$id3" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const [id1, id2, id3] = process.argv.slice(2);
const key = (regex) => ({ has: { field: 'key', regex }, kind: 'block_mapping_pair' });
const named = (name) => key(`^["']?${name}["']?$`);
const jobs = { inside: { kind: 'block_node', inside: key('^jobs$') }, kind: 'block_mapping' };
const hidden = ' ast-grep scan skips hidden folders and files, so a plain run reads none of the hidden ones among this row’s files; the run needs --no-ignore hidden.';

const binding = (id, entry, value, misses, message) => ({
  tool: 'ast-grep', target: 'source', entry, value, severity: 'error', rung: 1, run_point: 'commit', pair: 1,
  pair_path: '.github/workflows/check.yml', misses: misses + hidden,
  options: { files: ['**/.github/workflows/*.yml', '**/.github/workflows/*.yaml'], language: 'yaml', message: `${id}: ${message}` },
});

const rules = [
  {
    id: id1, concern: ['base/gates', 'command'], tags: ['base', 'gates', 'gates.command', 'subject.checks'],
    definition: 'A job with steps states how long it may run. A job that calls another workflow states none. Files that a project excuses from this are the project’s own list.',
    relations: { relates: ['gates.command.8'] },
    binding: binding(id1, 'workflow-job-no-timeout', {
      kind: 'block_mapping_pair',
      inside: jobs,
      has: { field: 'value', has: { kind: 'block_mapping', all: [{ has: named('steps') }, { not: { has: named('timeout-minutes') } }] } },
    }, 'Reads that the key is there, not its number. A job written as a flow mapping is not read.',
    'a job with steps states no timeout; set timeout-minutes on it'),
  },
  {
    id: id2, concern: ['base/supply', 'workflows'], tags: ['base', 'supply', 'supply.workflows', 'subject.checks'],
    definition: 'In a folded block a # is part of the text, so it breaks the expression and is no comment.',
    binding: binding(id2, 'workflow-folded-if-hash', {
      kind: 'block_scalar',
      regex: '^>[^\\n]*\\n[\\s\\S]*#',
      inside: { kind: 'block_node', inside: key('^if$') },
    }, 'Reads a folded if: only; a # inside a quoted string of such a block is refused too.',
    'a # inside a folded if: is part of the expression; move the comment above the key'),
  },
  {
    id: id3, concern: ['base/supply', 'workflows'], tags: ['base', 'supply', 'supply.workflows', 'subject.checks'],
    definition: 'A job whose condition reads the result of a needed job starts it with always() && needs., so the condition is the only thing that decides whether the job runs.',
    cons: ['!cancelled() and failure() in the place of always() can be right and are refused all the same.'],
    binding: binding(id3, 'workflow-needs-result-no-always', {
      kind: 'block_mapping_pair',
      all: [
        { has: { field: 'key', regex: '^if$' } },
        { has: { field: 'value', regex: 'needs\\.(\\*|[\\w-]+)\\.result' } },
        { not: { has: { field: 'value', regex: '^([>|][-+0-9]*\\s+|["\'])?(\\$\\{\\{)?\\s*always\\(\\)\\s*&&\\s*needs\\.' } } },
      ],
      inside: { kind: 'block_mapping', inside: { kind: 'block_node', inside: { kind: 'block_mapping_pair', inside: jobs } } },
    }, 'Reads a job’s if: that names needs.<job>.result or needs.*.result; a publish or deploy job that reads no result, and a job written as a flow mapping, are not read.',
    'start this condition with always() && needs.'),
  },
];

const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
for (const want of rules) {
  const [layer, name] = want.concern;
  const path = `rulebook/${layer}/rules/${name}.jsonl`;
  const rows = fs.readFileSync(path, 'utf8').split('\n').filter(Boolean);
  const at = rows.findIndex((l) => JSON.parse(l).id === want.id);
  assert.ok(at >= 0, want.id);
  const rule = JSON.parse(rows[at]);
  assert.equal((rule.bindings ?? []).length, 0);
  rule.files = ['.github/workflows/*.yml', '.github/workflows/*.yaml'];
  rule.tags = want.tags;
  rule.reasoning = { definition: want.definition, ...(want.cons ? { cons: want.cons } : {}) };
  if (want.relations) rule.relations = want.relations;
  rule.pairs = [{ number: 1, target: 'source' }];
  rule.bindings = [want.binding];
  assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
  rows[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
  fs.writeFileSync(path, rows.map((l) => l + '\n').join(''));
}
JS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
ids
if grep -qF '"decision_id":"decide-trial-workflow-jobs-and-reruns"' rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
node - "$id1" "$id2" "$id3" <<'JS'
const fs = require('node:fs');
const row = {"cited_bindings":[],"cited_rules":[],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-trial-workflow-jobs-and-reruns","position":null,"rejected":["Rewording gates.command.8: it is in force and speaks of the release test jobs alone."],"text":"Three rules read a workflow's jobs and conditions, and the rule against rerunning a test to green reads its entries. They go to trial once the hosted run has proved every pair.","title":"Workflow job rules and the rerun rule go to trial","who":"hand edit"};
row.cited_rules = [...process.argv.slice(2), 'tests.flakes.1'];
fs.appendFileSync('rulebook/decisions.jsonl', JSON.stringify(row) + '\n');
JS
# A rule is not promoted without a source, and this one has none.
gragas rule edit tests.flakes.1 --source own-book-rows-second --apply
for id in "$id1" "$id2" "$id3" tests.flakes.1; do
  gragas rule promote "$id" --decision decide-trial-workflow-jobs-and-reruns --apply
done
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
