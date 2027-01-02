# Three report rules in gates.plants: lychee, dependency-cruiser and agnix.
# Run with bash from the root of the repository. "add" writes them, proposed, with their pairs. "promote" moves
# them to trial, and runs only after the hosted run has proved every pair. It stops at the first thing that
# isn't as expected.
set -euo pipefail

id_of() {
  node -e 'const fs = require("node:fs");
const rows = fs.readFileSync("rulebook/base/gates/rules/plants.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const found = rows.filter((r) => r.statement === process.argv[1]);
if (found.length !== 1) { console.error("not there once: " + process.argv[1]); process.exit(1); }
console.log(found[0].id);' "$1"
}

add() {
# Nothing is written where one of the marks or statements is there already.
for mark in lychee-report dependency-cruiser-report agnix-report; do
  if grep -qF "\"tag_id\":\"$mark\"" rulebook/tags.jsonl; then echo "$mark is taken." >&2; exit 1; fi
done

# 1. The three marks and their scopes
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const marks = [["lychee-report","A project that checks links with lychee and writes its report, so the rule that reads it binds it."],["dependency-cruiser-report","A project that runs dependency-cruiser and writes its report, so the rule that reads it binds it."],["agnix-report","A project that runs agnix and writes its report, so the rule that reads it binds it."]];
const rowsOf = (file) => fs.readFileSync('rulebook/' + file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const append = (file, rows, key) => {
  const held = rowsOf(file);
  for (const row of rows) assert.ok(!held.some((h) => h[key] === row[key]), file + ' holds ' + row[key]);
  fs.appendFileSync('rulebook/' + file, rows.map((r) => JSON.stringify(r) + '\n').join(''));
};
// Each mark takes the next free place, each scope the next free id.
const place = Math.max(0, ...rowsOf('tags.jsonl').filter((t) => t.dimension_id === 'mark').map((t) => t.position));
append('tags.jsonl', marks.map(([name, description], i) => ({ description, dimension_id: 'mark', name, position: place + i + 1, tag_id: name })), 'tag_id');
const last = Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2))));
const scoped = marks.map(([tag], i) => ({ tag, id: 's-' + (last + i + 1) }));
// A scope's files are a path tag of its own: the pin, which every project here tracks.
const pin = '**/.gragas/pin.json';
append('tags.jsonl', scoped.map((x) => ({ description: pin, dimension_id: 'path', tag_id: 'path.' + x.id })), 'tag_id');
append('tag_matchers.jsonl', scoped.map((x) => ({ matcher_kind: 'path', pattern: pin, tag_id: 'path.' + x.id })), 'tag_id');
append('scopes.jsonl', scoped.map((x) => ({ description: '[] [' + JSON.stringify(pin) + '] [' + JSON.stringify(x.tag) + ']', scope_id: x.id })), 'scope_id');
append('scope_tags.jsonl', scoped.flatMap((x) => [x.tag, 'path.' + x.id].map((tag_id) => ({ is_excluded: false, scope_id: x.id, tag_id }))), 'scope_id');
JS

# 2. The rules
gragas rule new --concern gates.plants --statement "Hold, in a project that declares lychee-report, a report of its last lychee run, in which lychee looked at one link or more and none failed." --strength must --source own-book-rows-second --apply
gragas rule new --concern gates.plants --statement "Hold, in a project that declares dependency-cruiser-report, a report of its last dependency-cruiser run, in which the tool read at least one module." --strength must --source own-book-rows-second --apply
gragas rule new --concern gates.plants --statement "Hold, in a project that declares agnix-report, a report of its last agnix run, in which the tool checked at least one file." --strength must --source own-book-rows-second --apply
id1=$(id_of "Hold, in a project that declares lychee-report, a report of its last lychee run, in which lychee looked at one link or more and none failed.")
id2=$(id_of "Hold, in a project that declares dependency-cruiser-report, a report of its last dependency-cruiser run, in which the tool read at least one module.")
id3=$(id_of "Hold, in a project that declares agnix-report, a report of its last agnix run, in which the tool checked at least one file.")
echo "the rules: $id1 $id2 $id3"

# 3. The pairs
mkdir -p "rulebook/pairs/$id1/1" "rulebook/pairs/$id1/2" "rulebook/pairs/$id2/1" "rulebook/pairs/$id3/1"
cat > "rulebook/pairs/$id1/1/bad.json" <<'PAIR'
{"total":0,"successful":0,"errors":0,"timeouts":0,"unknown":0,"unsupported":0}
PAIR
cat > "rulebook/pairs/$id1/1/good.json" <<'PAIR'
{"total":3,"successful":3,"errors":0,"timeouts":0,"unknown":0,"unsupported":0}
PAIR
cat > "rulebook/pairs/$id1/2/bad.json" <<'PAIR'
{"total":3,"successful":2,"errors":1,"timeouts":0,"unknown":0,"unsupported":0}
PAIR
cat > "rulebook/pairs/$id1/2/good.json" <<'PAIR'
{"total":3,"successful":3,"errors":0,"timeouts":0,"unknown":0,"unsupported":0}
PAIR
cat > "rulebook/pairs/$id2/1/bad.json" <<'PAIR'
{"summary":{"totalCruised":0}}
PAIR
cat > "rulebook/pairs/$id2/1/good.json" <<'PAIR'
{"summary":{"totalCruised":2}}
PAIR
cat > "rulebook/pairs/$id3/1/bad.json" <<'PAIR'
{"files_checked":0}
PAIR
cat > "rulebook/pairs/$id3/1/good.json" <<'PAIR'
{"files_checked":2}
PAIR
sha256sum -c - <<SUMS
a4876e3ba80346b96996be2e641557c5a7dfbc4a17c0a393562cfe9ce1f48f42  rulebook/pairs/$id1/1/bad.json
9399dfe0b3f47ebaaa808ac1e51fb36ae9d5d5f2da61718131d3f0f00d4ad911  rulebook/pairs/$id1/1/good.json
af7bf921ed3a170810f70d0aa47f3e5830dab90e584e9b790983305555f4a5b3  rulebook/pairs/$id1/2/bad.json
9399dfe0b3f47ebaaa808ac1e51fb36ae9d5d5f2da61718131d3f0f00d4ad911  rulebook/pairs/$id1/2/good.json
5c8fdb25f811cc4b9b4ac35ee7adff4d8165ccad94752d04a6f5fa451ffbf735  rulebook/pairs/$id2/1/bad.json
4a6d34ebb5d6ac76a38d7aa32ce076c79415a71b4fd43afac35846d75ada6dd3  rulebook/pairs/$id2/1/good.json
fa5451166127c0f0c932bb269fa066c88d5d6ddf076385e95ccd908d4c650924  rulebook/pairs/$id3/1/bad.json
b2d471218ff973f6d46f090c34769f7c6b7b133940581ec9e5d1a14640a11e5d  rulebook/pairs/$id3/1/good.json
SUMS

# 4. The fields of each line that the command does not write
node - "$id1" "$id2" "$id3" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const rules = [{"statement":"Hold, in a project that declares lychee-report, a report of its last lychee run, in which lychee looked at one link or more and none failed.","mark":"lychee-report","about":"A project that checks links with lychee and writes its report, so the rule that reads it binds it.","pairs":[{"number":1,"target":"config"},{"number":2,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"lychee_report_looked_none","options":{"rego":"package gragas.lychee_report_looked_none\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-lychee.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"lychee-report: the lychee report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nok(report) if {\n\tis_number(report.total)\n\treport.total > 0\n\tis_number(report.successful)\n\treport.successful > 0\n}\n\ndeny contains {\"msg\": \"lychee-report: the lychee report says no link was looked at\", \"file\": item.path} if {\n\tsome item in mine\n\tnot ok(item.contents)\n}\n","report":"lychee"},"severity":"error","rung":1,"run_point":"push","pair":1,"pair_path":"report-lychee.json","misses":"The project's own line writes reports/lychee.json. A run over some files only stays green, and a link the run was told to exclude is not read. One report is read, at that path. The rule holds only where the project declares lychee-report: a project that has the tool and does not declare it is not held. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact. The run comes before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"lychee_report_failed","options":{"rego":"package gragas.lychee_report_failed\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-lychee.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"lychee-report: the lychee report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nok(report) if {\n\treport.errors == 0\n\treport.timeouts == 0\n\treport.unknown == 0\n\treport.unsupported == 0\n}\n\ndeny contains {\"msg\": \"lychee-report: the lychee report says a link failed, timed out or could not be checked\", \"file\": item.path} if {\n\tsome item in mine\n\tnot ok(item.contents)\n}\n","report":"lychee"},"severity":"error","rung":1,"run_point":"push","pair":2,"pair_path":"report-lychee.json","misses":"The project's own line writes reports/lychee.json. A run over some files only stays green, and a link the run was told to exclude is not read. One report is read, at that path. The rule holds only where the project declares lychee-report: a project that has the tool and does not declare it is not held. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact. The run comes before the gate, in the same job, and nothing here reads that it does."}]},{"statement":"Hold, in a project that declares dependency-cruiser-report, a report of its last dependency-cruiser run, in which the tool read at least one module.","mark":"dependency-cruiser-report","about":"A project that runs dependency-cruiser and writes its report, so the rule that reads it binds it.","pairs":[{"number":1,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"dependency_cruiser_report_read_none","options":{"rego":"package gragas.dependency_cruiser_report_read_none\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-dependency-cruiser.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"dependency-cruiser-report: the dependency-cruiser report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nok(report) if {\n\tis_number(report.summary.totalCruised)\n\treport.summary.totalCruised > 0\n}\n\ndeny contains {\"msg\": \"dependency-cruiser-report: the dependency-cruiser report says no module was cruised\", \"file\": item.path} if {\n\tsome item in mine\n\tnot ok(item.contents)\n}\n","report":"dependency-cruiser"},"severity":"error","rung":1,"run_point":"push","pair":1,"pair_path":"report-dependency-cruiser.json","misses":"The project's own line writes reports/dependency-cruiser.json. What the run found against its rules is not read: that is its exit. A run over some folders only stays green. One report is read, at that path. The rule holds only where the project declares dependency-cruiser-report: a project that has the tool and does not declare it is not held. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact. The run comes before the gate, in the same job, and nothing here reads that it does."}]},{"statement":"Hold, in a project that declares agnix-report, a report of its last agnix run, in which the tool checked at least one file.","mark":"agnix-report","about":"A project that runs agnix and writes its report, so the rule that reads it binds it.","pairs":[{"number":1,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"agnix_report_read_none","options":{"rego":"package gragas.agnix_report_read_none\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-agnix.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"agnix-report: the agnix report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nok(report) if {\n\tis_number(report.files_checked)\n\treport.files_checked > 0\n}\n\ndeny contains {\"msg\": \"agnix-report: the agnix report says no file was checked\", \"file\": item.path} if {\n\tsome item in mine\n\tnot ok(item.contents)\n}\n","report":"agnix"},"severity":"error","rung":1,"run_point":"push","pair":1,"pair_path":"report-agnix.json","misses":"The project's own line writes reports/agnix.json. What the run found is not read: that is its exit. A run over some files only stays green. One report is read, at that path. The rule holds only where the project declares agnix-report: a project that has the tool and does not declare it is not held. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact. The run comes before the gate, in the same job, and nothing here reads that it does."}]}];
const ids = process.argv.slice(2);
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const path = 'rulebook/base/gates/rules/plants.jsonl';
const rows = fs.readFileSync(path, 'utf8').split('\n').filter(Boolean);
const scopes = fs.readFileSync('rulebook/scope_tags.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
rules.forEach((want, i) => {
  const at = rows.findIndex((l) => JSON.parse(l).id === ids[i]);
  assert.ok(at >= 0, ids[i]);
  const rule = JSON.parse(rows[at]);
  assert.equal((rule.bindings ?? []).length, 0);
  const own = scopes.filter((t) => t.tag_id === want.mark);
  assert.equal(own.length, 1, want.mark);
  rule.files = ['repository'];
  rule.scopes = [own[0].scope_id];
  rule.tags = ['base', 'gates', 'gates.plants', 'subject.checks'];
  rule.reasoning = {
    definition: "The script that runs the policies asks for the report, and is red where it is absent, empty, in git or older than a file of the project. Each entry reads it for one reason. The tool is not run again: the project's own line writes the report before the gate.",
    pros: ['A run that looked at nothing is read from what the tool wrote, not from how it ended.'],
    cons: ['Every gate that reads it needs the run before it, on the same files.'],
  };
  rule.pairs = want.pairs;
  rule.bindings = want.bindings;
  assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
  rows[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
});
fs.writeFileSync(path, rows.map((l) => l + '\n').join(''));
JS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
id1=$(id_of "Hold, in a project that declares lychee-report, a report of its last lychee run, in which lychee looked at one link or more and none failed.")
id2=$(id_of "Hold, in a project that declares dependency-cruiser-report, a report of its last dependency-cruiser run, in which the tool read at least one module.")
id3=$(id_of "Hold, in a project that declares agnix-report, a report of its last agnix run, in which the tool checked at least one file.")
if grep -qF '"decision_id":"decide-trial-tool-report-rules"' rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
node - "$id1" "$id2" "$id3" <<'JS'
const fs = require('node:fs');
const row = {"cited_bindings":[],"cited_rules":[],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-trial-tool-report-rules","position":null,"rejected":["One entry on gates.plants.5: that rule has no scope, so a project without the tool would be red for its report."],"text":"Three rules read the report of lychee, dependency-cruiser and agnix, each where the project declares its mark. They go to trial once the hosted run has proved every pair.","title":"The three tool report rules go to trial","who":"hand edit"};
row.cited_rules = process.argv.slice(2);
fs.appendFileSync('rulebook/decisions.jsonl', JSON.stringify(row) + '\n');
JS
gragas rule promote "$id1" --decision decide-trial-tool-report-rules --apply
gragas rule promote "$id2" --decision decide-trial-tool-report-rules --apply
gragas rule promote "$id3" --decision decide-trial-tool-report-rules --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
