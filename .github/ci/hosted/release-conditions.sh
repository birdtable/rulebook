# supply.release.6: two conditions a release may have, and the Conftest policies that hold them.
# Run with bash from the root of the repository. "add" writes the edit, the scope, seven policies and their pairs,
# and takes the ast-grep entry out that refused every condition. "promote" writes the decision on the new entries,
# and runs only after the hosted run has proved every pair. The rule is active already, so no status moves. It
# stops at the first thing that isn't as expected.
set -euo pipefail

# The policies. The part before the first "=== " line begins each of them, below its package line.
IFS= read -r -d '' POLICIES <<'TEXT' || true
# The workflows a pushed tag starts. YAML reads the key on as true where the file does not quote it.
release contains item if {
	some item in input
	regex.match(`(^|/)\.github/workflows/[^/]+\.ya?ml$`, item.path)
	some on in {"on", "true"}
	some event, _ in item.contents[on].push
	event == "tags"
}
=== supply_release_6_conditional 3
# A job may have one of two conditions, each in one spelling. What stands in them is for the other policies.
allowed(job) if job["if"] == "${{ always() }}"

allowed(job) if {
	is_string(job["if"])
	startswith(job["if"], "${{ !cancelled() && ")
	endswith(job["if"], " }}")
}

deny contains {"msg": sprintf("supply.release.6: job %v of %v has a condition that is neither of the two allowed", [id, item.path]), "file": item.path} if {
	some item in release
	some id, job in item.contents.jobs
	some key, _ in job
	key == "if"
	not allowed(job)
}
=== supply_release_6_step 4
deny contains {"msg": sprintf("supply.release.6: a step of job %v in %v has a condition", [id, item.path]), "file": item.path} if {
	some item in release
	some id, job in item.contents.jobs
	some step in job.steps
	some key, _ in step
	key == "if"
}
=== supply_release_6_asks_needs 5
needs(job) := {job.needs} if is_string(job.needs)

needs(job) := {name | some name in job.needs} if is_array(job.needs)

# One term for each need, and nothing else.
asks_each(job) if {
	names := needs(job)
	count(names) != 0
	terms := split(trim_suffix(trim_prefix(job["if"], "${{ "), " }}"), " && ")
	count(terms) - count(names) == 1
	terms[0] == "!cancelled()"
	{term | some i, term in terms; i != 0} == {sprintf("needs.%v.result == 'success'", [name]) | some name in names}
}

deny contains {"msg": sprintf("supply.release.6: the condition of job %v in %v does not ask of each of its needs, and of nothing else, that it succeeded", [id, item.path]), "file": item.path} if {
	some item in release
	some id, job in item.contents.jobs
	is_string(job["if"])
	startswith(job["if"], "${{ !cancelled() && ")
	not asks_each(job)
}
=== supply_release_6_last_writes 6
# The job's own rights, or the workflow's where the job names none. Where neither does, another policy says so.
rights(item, job) := object.get(job, "permissions", object.get(item.contents, "permissions", {}))

no_write(item, job) if rights(item, job) == "read-all"

no_write(item, job) if {
	held := rights(item, job)
	is_object(held)
	every right in held {
		right in {"read", "none"}
	}
}

deny contains {"msg": sprintf("supply.release.6: job %v of %v always runs and holds a write right", [id, item.path]), "file": item.path} if {
	some item in release
	some id, job in item.contents.jobs
	job["if"] == "${{ always() }}"
	not no_write(item, job)
}
=== supply_release_6_last_rights 7
written(holder) if {
	some key, _ in holder
	key == "permissions"
}

deny contains {"msg": sprintf("supply.release.6: job %v of %v always runs, and its permissions are written down nowhere", [id, item.path]), "file": item.path} if {
	some item in release
	some id, job in item.contents.jobs
	job["if"] == "${{ always() }}"
	not written(job)
	not written(item.contents)
}
=== supply_release_6_last_needs 8
needs(job) := {job.needs} if is_string(job.needs)

needs(job) := {name | some name in job.needs} if is_array(job.needs)

needs_all(item, id, job) if {
	names := needs(job)
	count(names) != 0
	names == {other | some other, _ in item.contents.jobs; other != id}
}

deny contains {"msg": sprintf("supply.release.6: job %v of %v always runs and does not need every other job", [id, item.path]), "file": item.path} if {
	some item in release
	some id, job in item.contents.jobs
	job["if"] == "${{ always() }}"
	not needs_all(item, id, job)
}
=== supply_release_6_last_results 9
needs(job) := {job.needs} if is_string(job.needs)

needs(job) := {name | some name in job.needs} if is_array(job.needs)

# What the job hands to its steps or to the workflow it calls. A step's name and a comment are not in it.
given(job) := json.marshal([object.get(job, "env", {}), object.get(job, "with", {}), [part |
	some step in job.steps
	is_object(step)
	some key in {"env", "run", "with"}
	part := step[key]
]])

handed(job) if regex.match(`\$\{\{[^}]*\b(toJSON\(needs\)|needs\.\*\.result\b)`, given(job))

handed(job) if {
	every name in needs(job) {
		regex.match(`^[A-Za-z0-9_-]+$`, name)
		regex.match(sprintf(`\$\{\{[^}]*\bneeds\.%v\.result\b`, [name]), given(job))
	}
}

deny contains {"msg": sprintf("supply.release.6: job %v of %v always runs and is not handed the result of each of its needs", [id, item.path]), "file": item.path} if {
	some item in release
	some id, job in item.contents.jobs
	job["if"] == "${{ always() }}"
	not handed(job)
}
TEXT
export POLICIES

# rows check | rows definition | rows rest: every mode works the whole change out first, and stops before it writes
# anything when one thing isn't as expected. "definition" writes that one field, since it goes before the command.
rows() {
node - "$1" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const mode = process.argv[2];
const ID = 'supply.release.6';
const files = new Map();
const read = (path) => files.get(path) ?? fs.readFileSync(path, 'utf8');
const rowsOf = (file) => read('rulebook/' + file).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const append = (file, rows, key) => {
  const held = rowsOf(file);
  for (const row of rows) assert.ok(!held.some((h) => h[key] === row[key]), file + ' holds ' + row[key]);
  files.set('rulebook/' + file, read('rulebook/' + file) + rows.map((r) => JSON.stringify(r) + '\n').join(''));
};
const once = (text, from, to) => {
  assert.equal(text.split(from).length, 2, 'not there exactly once: ' + from);
  return text.split(from).join(to);
};

// The tools this needs are locked, and the three sources are as expected.
const lock = JSON.parse(read('plugins/lock.json'));
assert.ok(lock.plugins.some((p) => p.name === 'conftest' && p.version === '5.0.0'), 'plugins/lock.json holds no conftest 5.0.0');
assert.ok(read('tools.yaml').includes('\n  conftest@5.0.0: '), 'tools.yaml has no line for conftest 5.0.0');
assert.ok(rowsOf('tools.jsonl').some((r) => r.tool_id === 'conftest'), 'tools.jsonl has no conftest');
assert.ok(rowsOf('sources.jsonl').some((r) => r.source_id === 'github-actions-workflow-syntax'));

// The rule's line.
const book = 'rulebook/base/supply/rules/release.jsonl';
const lines = read(book).split('\n').filter(Boolean);
const at = lines.findIndex((l) => JSON.parse(l).id === ID);
assert.ok(at >= 0, ID + ' is not in ' + book);
const rule = JSON.parse(lines[at]);
if (mode !== 'rest') assert.equal(JSON.stringify(rule), lines[at], 'the line has another form');
assert.equal(rule.status, 'active');
assert.ok(!('scopes' in rule), ID + ' has a scope');
assert.deepEqual(rule.pairs.map((p) => p.number), [1, 2, 3]);
assert.deepEqual(rule.bindings.map((b) => b.entry), ['supply-release-6-publish-builds', 'supply-release-6-continue-on-error', 'supply-release-6-conditional']);
assert.deepEqual(rule.sources.map((s) => s.ref), ['decision-65-supply']);

const definition = (text) => once(once(text,
  'runs only when all passed: no if: and no continue-on-error anywhere in the workflow, held by a test that reads the file.',
  "runs only when all passed: no continue-on-error anywhere in the workflow, and no if: on any job or step but the two forms below, held by a test that reads the file. The first form is the publish job's: !cancelled() && needs.build.result == 'success' && needs.test.result == 'success', with one such term for each job in its needs and nothing else. It lets a release pass a skipped job further up the chain, where GitHub would skip the publish job too. It is never always(): when somebody cancels a run, GitHub evaluates the condition again, and a job whose condition is still true goes on. Both forms are written inside GitHub's expression signs, a dollar sign and two opening braces before and two closing braces after, since YAML gives a leading ! a meaning of its own. The second form is the last job's: always(). That job needs every other job, its permissions (its own or the workflow's) are written down and hold no write, and it ends red for each need whose result is not success, a cancelled one too, unless it names that need as one that may be skipped and the result is skipped."),
  "The publish job needs every job, has no if: and no continue-on-error, and runs none of the module's code",
  "The publish job needs every test and build job, has no if: but the first form and no continue-on-error, and runs none of the module's code");

if (mode === 'rest') assert.ok(rule.reasoning.definition.includes('The second form is the last job'), 'the definition is not written yet');
else rule.reasoning.definition = definition(rule.reasoning.definition);

const put = () => {
  lines[at] = JSON.stringify(rule);
  files.set(book, lines.map((l) => l + '\n').join(''));
};
if (mode === 'definition') {
  put();
} else {
  append('sources.jsonl', [
    { kind: 'vendor-document', locator: 'url:https://docs.github.com/en/actions/reference/workflows-and-actions/expressions', source_id: 'github-actions-expressions', title: 'GitHub Actions: Evaluate expressions in workflows and actions', verified: '2027-01-01' },
    { kind: 'vendor-document', locator: 'url:https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-cancellation', source_id: 'github-actions-workflow-cancellation', title: 'GitHub Actions: Workflow cancellation reference', verified: '2027-01-01' },
  ], 'source_id');
  append('decisions.jsonl', [
    {"cited_bindings":[],"cited_rules":["supply.release.6"],"cited_sources":["github-actions-expressions","github-actions-workflow-cancellation","github-actions-workflow-syntax"],"decided_on":"2027-01-02","decision_id":"decide-statement-supply-release-6","position":null,"rejected":["always() on the publish job: GitHub evaluates the condition again when a run is cancelled, and a job whose condition is still true goes on, so a cancelled release would be published.","Any conditional that names some of the needs: a job left out could fail and the release would still go out."],"text":"The rule refused every conditional in a release workflow. It now allows two. A publish job may ask that the run is not cancelled and that each of its needs succeeded, each by its name. A last job without a write right may always run, if it fails for every need that did not succeed. The one exception is a need that it names as one that may skip and that did skip: a named need that failed or was cancelled still fails it. This loosens the rule for these two forms alone; continue-on-error and a checkout in the publish job stay refused.","title":"supply.release.6 allows two conditionals","who":"hand edit"},
  ], 'decision_id');

  // The scope takes the next free id. It has path tags alone, so the rule stays in force in every project, and its
  // files are what the policies read. caps.json is placed with them, so a project with no workflow has a file too.
  const globs = ['**/.github/workflows/*.yml', '**/.github/workflows/*.yaml', '**/.gragas/presets/conftest/caps.json'];
  const scope = 's-' + (Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2)))) + 1);
  append('tags.jsonl', [{ description: globs.join(' '), dimension_id: 'path', tag_id: 'path.' + scope }], 'tag_id');
  append('tag_matchers.jsonl', globs.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + scope })), 'tag_id');
  append('scopes.jsonl', [{ description: '[] [' + globs.map((g) => JSON.stringify(g)).join(' ') + '] []', scope_id: scope }], 'scope_id');
  append('scope_tags.jsonl', [{ is_excluded: false, scope_id: scope, tag_id: 'path.' + scope }], 'scope_id');

  // The seven entries.
  const [head, ...parts] = process.env.POLICIES.split(/^=== /m);
  const read1 = 'A release workflow that no pushed tag starts is not read, nor one that says push with no tags below it. It reads every workflow a pushed tag starts, a test workflow too. A workflow that one of its jobs calls is not read, in this repository or another, and neither is an action of the project\'s own. ';
  const last = 'Whether the last job\'s own step really fails is not seen, only that the results of its needs are handed to it, so a step that lets a need it names as one that may skip also fail is not seen either. A secret or an environment that the job uses is not seen: a job that publishes with a secret and holds no write right passes as a last job. ';
  const misses = {
    supply_release_6_conditional: read1 + 'Each of the two forms is read in one spelling, and another spelling is red. Which job publishes is not seen: a build or test job may have the first form too.',
    supply_release_6_step: read1 + 'A condition inside a run line is not seen.',
    supply_release_6_asks_needs: read1 + 'The form is read in one spelling, and another spelling is red. That the publish job needs every test and build job is not seen: it reads the needs the job names.',
    supply_release_6_last_writes: read1 + last + 'A right written as anything but read or none is red.',
    supply_release_6_last_rights: read1 + last,
    supply_release_6_last_needs: read1 + last,
    supply_release_6_last_results: read1 + last + 'toJSON(needs) and needs.*.result are read in that spelling.',
  };
  const entries = parts.map((part) => {
    const [, entry, pair, body] = part.match(/^(\w+) (\d)\n([\s\S]*)$/);
    const rego = 'package gragas.' + entry + '\n\n' + head + '\n' + body;
    assert.ok(misses[entry], entry);
    return { tool: 'conftest', target: 'config', entry, options: { rego }, severity: 'error', rung: 2, run_point: 'commit', pair: Number(pair), pair_path: '.github/workflows/release.yml', misses: misses[entry].trim() };
  });
  assert.deepEqual(entries.map((e) => e.pair), [3, 4, 5, 6, 7, 8, 9]);
  assert.equal(entries.length, Object.keys(misses).length);

  rule.sources.push(
    { ref: 'github-actions-expressions', where: 'Status check functions: always returns true even when canceled, and the recommended alternative is !cancelled()', backs: 'statement' },
    { ref: 'github-actions-workflow-cancellation', where: 'step 1: on a cancel the server evaluates the if of each running job again, and a job whose condition is true is not canceled', backs: 'statement' },
    { ref: 'github-actions-workflow-syntax', where: "jobs.<job_id>.needs: a failure or skip applies to all later jobs of the chain, unless a job's conditional makes it continue", backs: 'statement' },
  );
  rule.pairs = [...rule.pairs.slice(0, 2), ...entries.map((e) => ({ number: e.pair, target: 'config' }))];
  rule.bindings = [...rule.bindings.slice(0, 2), ...entries];
  const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
  rule.scopes = [scope];
  assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
  const sorted = Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]]));
  lines[at] = JSON.stringify(sorted);
  files.set(book, lines.map((l) => l + '\n').join(''));
}
if (mode !== 'check') for (const [path, text] of files) fs.writeFileSync(path, text);
JS
}

add() {
# Everything is checked before anything is written.
grep -qx 'supply\.release\.6' rulebook/ids.lock || { echo 'supply.release.6 is not there.' >&2; exit 1; }
for n in 4 5 6 7 8 9; do
  [ ! -e "rulebook/pairs/supply.release.6/$n" ] || { echo "pair $n is there already." >&2; exit 1; }
done
rows check

# 1. The definition, then the statement by its command, then the rest of the rows
rows definition
gragas rule edit supply.release.6 --statement "After the tag build and before publish, a release step unpacks the archive, runs version and one start test and compares its digest with the one the tests saw; the publish job needs every test and build job, the workflow has no continue-on-error and no conditional but two: a publish job may ask that nobody cancelled the run and that each of its needs, by name, succeeded, and a last job with no write right may always run, if it fails for every need that did not succeed, except a need it names as one that may skip and that did skip; the publishing job runs no project code, except that the deploy job of a service may run its infrastructure description, and nothing else of the project, from the tag's tree." --apply
rows rest

# 2. The pairs. Pair 3 stays as it is. The good side of the six new ones is one text, with both forms in it.
mkdir -p rulebook/pairs/supply.release.6/{4,5,6,7,8,9}
cat > rulebook/pairs/supply.release.6/4/good.yml <<'PAIR'
name: release
on:
  push:
    tags: ["v*"]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - run: make archive
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: archive
          path: dist
  test:
    needs: [build]
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: archive
      - run: tar -xzf tool.tar.gz && ./tool --version
  publish:
    needs: [build, test]
    if: ${{ !cancelled() && needs.build.result == 'success' && needs.test.result == 'success' }}
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - run: gh release edit "$GITHUB_REF_NAME" --draft=false
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
  report:
    needs: [build, test, publish]
    if: ${{ always() }}
    runs-on: ubuntu-24.04
    permissions: {}
    steps:
      - name: fail for each need that did not succeed
        env:
          NEEDS: ${{ toJSON(needs) }}
        run: jq -e 'all(.[]; .result == "success")' <<<"$NEEDS"
PAIR
for n in 5 6 7 8 9; do cp rulebook/pairs/supply.release.6/4/good.yml "rulebook/pairs/supply.release.6/$n/good.yml"; done
cat > rulebook/pairs/supply.release.6/4/bad.yml <<'PAIR'
name: release
on:
  push:
    tags: ["v*"]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - run: make archive
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: archive
          path: dist
  test:
    needs: [build]
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: archive
      - run: tar -xzf tool.tar.gz && ./tool --version
  publish:
    needs: [build, test]
    if: ${{ !cancelled() && needs.build.result == 'success' && needs.test.result == 'success' }}
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - run: gh release edit "$GITHUB_REF_NAME" --draft=false
        if: github.ref_type == 'tag'
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
  report:
    needs: [build, test, publish]
    if: ${{ always() }}
    runs-on: ubuntu-24.04
    permissions: {}
    steps:
      - name: fail for each need that did not succeed
        env:
          NEEDS: ${{ toJSON(needs) }}
        run: jq -e 'all(.[]; .result == "success")' <<<"$NEEDS"
PAIR
cat > rulebook/pairs/supply.release.6/5/bad.yml <<'PAIR'
name: release
on:
  push:
    tags: ["v*"]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - run: make archive
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: archive
          path: dist
  test:
    needs: [build]
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: archive
      - run: tar -xzf tool.tar.gz && ./tool --version
  publish:
    needs: [build, test]
    if: ${{ !cancelled() && needs.build.result == 'success' }}
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - run: gh release edit "$GITHUB_REF_NAME" --draft=false
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
  report:
    needs: [build, test, publish]
    if: ${{ always() }}
    runs-on: ubuntu-24.04
    permissions: {}
    steps:
      - name: fail for each need that did not succeed
        env:
          NEEDS: ${{ toJSON(needs) }}
        run: jq -e 'all(.[]; .result == "success")' <<<"$NEEDS"
PAIR
cat > rulebook/pairs/supply.release.6/6/bad.yml <<'PAIR'
name: release
on:
  push:
    tags: ["v*"]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - run: make archive
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: archive
          path: dist
  test:
    needs: [build]
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: archive
      - run: tar -xzf tool.tar.gz && ./tool --version
  publish:
    needs: [build, test]
    if: ${{ !cancelled() && needs.build.result == 'success' && needs.test.result == 'success' }}
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - run: gh release edit "$GITHUB_REF_NAME" --draft=false
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
  report:
    needs: [build, test, publish]
    if: ${{ always() }}
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - name: fail for each need that did not succeed
        env:
          NEEDS: ${{ toJSON(needs) }}
        run: jq -e 'all(.[]; .result == "success")' <<<"$NEEDS"
PAIR
cat > rulebook/pairs/supply.release.6/7/bad.yml <<'PAIR'
name: release
on:
  push:
    tags: ["v*"]
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - run: make archive
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: archive
          path: dist
  test:
    needs: [build]
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: archive
      - run: tar -xzf tool.tar.gz && ./tool --version
  publish:
    needs: [build, test]
    if: ${{ !cancelled() && needs.build.result == 'success' && needs.test.result == 'success' }}
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - run: gh release edit "$GITHUB_REF_NAME" --draft=false
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
  report:
    needs: [build, test, publish]
    if: ${{ always() }}
    runs-on: ubuntu-24.04
    steps:
      - name: fail for each need that did not succeed
        env:
          NEEDS: ${{ toJSON(needs) }}
        run: jq -e 'all(.[]; .result == "success")' <<<"$NEEDS"
PAIR
cat > rulebook/pairs/supply.release.6/8/bad.yml <<'PAIR'
name: release
on:
  push:
    tags: ["v*"]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - run: make archive
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: archive
          path: dist
  test:
    needs: [build]
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: archive
      - run: tar -xzf tool.tar.gz && ./tool --version
  publish:
    needs: [build, test]
    if: ${{ !cancelled() && needs.build.result == 'success' && needs.test.result == 'success' }}
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - run: gh release edit "$GITHUB_REF_NAME" --draft=false
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
  report:
    needs: [build, publish]
    if: ${{ always() }}
    runs-on: ubuntu-24.04
    permissions: {}
    steps:
      - name: fail for each need that did not succeed
        env:
          NEEDS: ${{ toJSON(needs) }}
        run: jq -e 'all(.[]; .result == "success")' <<<"$NEEDS"
PAIR
cat > rulebook/pairs/supply.release.6/9/bad.yml <<'PAIR'
name: release
on:
  push:
    tags: ["v*"]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - run: make archive
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: archive
          path: dist
  test:
    needs: [build]
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: archive
      - run: tar -xzf tool.tar.gz && ./tool --version
  publish:
    needs: [build, test]
    if: ${{ !cancelled() && needs.build.result == 'success' && needs.test.result == 'success' }}
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - run: gh release edit "$GITHUB_REF_NAME" --draft=false
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
  report:
    needs: [build, test, publish]
    if: ${{ always() }}
    runs-on: ubuntu-24.04
    permissions: {}
    steps:
      - run: echo "the release has ended"
PAIR
sha256sum -c - <<'SUMS'
7649960b412e7d44d33bb97e8d2f8d265becb0a97a33a48fb29d1301f89288b7  rulebook/pairs/supply.release.6/4/bad.yml
23e7489b161887dfdff65265f8efcf9c330cfae1032443bb3c69586bc2a886e9  rulebook/pairs/supply.release.6/4/good.yml
e6943b6670d0af7187d657c81797c83f472af128de928054e329b77ccb38f75f  rulebook/pairs/supply.release.6/5/bad.yml
23e7489b161887dfdff65265f8efcf9c330cfae1032443bb3c69586bc2a886e9  rulebook/pairs/supply.release.6/5/good.yml
ee23431b7eb2d3bd6b1981875e5cfdb285012b0e6512aef2d32e1079d2f97a01  rulebook/pairs/supply.release.6/6/bad.yml
23e7489b161887dfdff65265f8efcf9c330cfae1032443bb3c69586bc2a886e9  rulebook/pairs/supply.release.6/6/good.yml
55e46474a38df85de31c8c280f8bde661eb0ab7b11644fccbc86c98cb16de6e4  rulebook/pairs/supply.release.6/7/bad.yml
23e7489b161887dfdff65265f8efcf9c330cfae1032443bb3c69586bc2a886e9  rulebook/pairs/supply.release.6/7/good.yml
ed1a8ac78e7aa413960faaf769a2cd6784e6c4f852440c92a1059de870042776  rulebook/pairs/supply.release.6/8/bad.yml
23e7489b161887dfdff65265f8efcf9c330cfae1032443bb3c69586bc2a886e9  rulebook/pairs/supply.release.6/8/good.yml
8cee80e4cff7c6041b16e374bfad03ee1e0f0ab7313dc17859248e006765768e  rulebook/pairs/supply.release.6/9/bad.yml
23e7489b161887dfdff65265f8efcf9c330cfae1032443bb3c69586bc2a886e9  rulebook/pairs/supply.release.6/9/good.yml
SUMS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
grep -qF '"entry":"supply_release_6_last_results"' rulebook/base/supply/rules/release.jsonl || { echo 'The policies are not there: run add first.' >&2; exit 1; }
if grep -qF '"decision_id":"decide-supply-release-6-policies"' rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
cat >> rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["supply.release.6"],"cited_sources":["github-actions-workflow-syntax"],"decided_on":"2027-01-02","decision_id":"decide-supply-release-6-policies","position":null,"rejected":["One policy for every reason: a binding holds one pair, so the reasons it does not show would be shown by nobody.","The ast-grep entry with the two forms let through: it reads one place of the file, and whether a job asks each of its needs takes two."],"text":"Seven Conftest policies take the place of the ast-grep entry that refused every condition in a release workflow. Each refuses one thing and has a pair of its own, which the hosted run has proved.","title":"Conftest reads the conditions of a release workflow","who":"hand edit"}
ROW
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
