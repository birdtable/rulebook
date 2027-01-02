# Two list rules in gates.exemptions: the list of skipped tests, and the lists of exemptions.
# Run with bash from the root of the repository, after tool-report-rules.sh. "add" writes them, proposed, with their
# pairs. "promote" moves them to trial, and runs only after the hosted run has proved every pair. It stops at the
# first thing that isn't as expected.
set -euo pipefail

id_of() {
  node -e 'const fs = require("node:fs");
const rows = fs.readFileSync("rulebook/base/gates/rules/exemptions.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const found = rows.filter((r) => r.statement === process.argv[1]);
if (found.length !== 1) { console.error("not there once: " + process.argv[1]); process.exit(1); }
console.log(found[0].id);' "$1"
}

add() {
# Nothing is written where one of the marks is there already.
for mark in skip-list exemption-lists; do
  if grep -qF "\"tag_id\":\"$mark\"" rulebook/tags.jsonl; then echo "$mark is taken." >&2; exit 1; fi
done

# 1. The two marks and their scopes
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const marks = [["skip-list","A project that lists the tests it skips in .github/ci/allowed-skips.txt, so the rule that reads the list binds it.",["**/.github/ci/allowed-skips.txt","**/.gragas/pin.json"]],["exemption-lists","A project that keeps lists of exemptions or known failures in JSON files, so the rule that reads them binds it.",["**/*exemptions*.json","**/*known-failures*.json","**/.gragas/pin.json"]]];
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
const scoped = marks.map(([tag, , paths], i) => ({ tag, paths, id: 's-' + (last + i + 1) }));
// A scope's files are a path tag of its own.
append('tags.jsonl', scoped.map((x) => ({ description: x.paths.join(' '), dimension_id: 'path', tag_id: 'path.' + x.id })), 'tag_id');
append('tag_matchers.jsonl', scoped.flatMap((x) => x.paths.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + x.id }))), 'tag_id');
const words = (a) => a.map((w) => JSON.stringify(w)).join(' ');
append('scopes.jsonl', scoped.map((x) => ({ description: '[] [' + words(x.paths) + '] [' + words([x.tag]) + ']', scope_id: x.id })), 'scope_id');
append('scope_tags.jsonl', scoped.flatMap((x) => [x.tag, 'path.' + x.id].map((tag_id) => ({ is_excluded: false, scope_id: x.id, tag_id }))), 'scope_id');
JS

# 2. The rules
gragas rule new --concern gates.exemptions --statement "Each line of the list of skipped tests gives the test, a reason, an owner and the day it ends." --strength must --source own-book-rows-second --apply
gragas rule new --concern gates.exemptions --statement "Each entry of a list of exemptions or known failures gives a ticket and the day it ends." --strength must --source own-book-rows-second --apply
id1=$(id_of "Each line of the list of skipped tests gives the test, a reason, an owner and the day it ends.")
id2=$(id_of "Each entry of a list of exemptions or known failures gives a ticket and the day it ends.")
echo "the rules: $id1 $id2"

# 3. The pairs
mkdir -p "rulebook/pairs/$id1/1" "rulebook/pairs/$id2/1" "rulebook/pairs/$id2/2"
cat > "rulebook/pairs/$id1/1/bad.txt" <<'PAIR'
# test id | reason | owner | expires
orders > keeps an order | its server is being moved | 2027-01-20
PAIR
cat > "rulebook/pairs/$id1/1/good.txt" <<'PAIR'
# test id | reason | owner | expires
orders > keeps an order | its server is being moved | shop-lead | 2027-01-20
PAIR
cat > "rulebook/pairs/$id2/1/bad.json" <<'PAIR'
{
  "exemptions": {
    "SHOW_TOTALS": {
      "reason": "its off path has no test yet",
      "ticket": "#12"
    }
  }
}
PAIR
cat > "rulebook/pairs/$id2/1/good.json" <<'PAIR'
{
  "exemptions": {
    "SHOW_TOTALS": {
      "reason": "its off path has no test yet",
      "ticket": "#12",
      "expires": "2027-01-20"
    }
  }
}
PAIR
cat > "rulebook/pairs/$id2/2/bad.json" <<'PAIR'
{
  "exemptions": {
    "SHOW_TOTALS": {
      "reason": "its off path has no test yet",
      "expires": "2027-01-20"
    }
  }
}
PAIR
cat > "rulebook/pairs/$id2/2/good.json" <<'PAIR'
{
  "exemptions": {
    "SHOW_TOTALS": {
      "reason": "its off path has no test yet",
      "ticket": "#12",
      "expires": "2027-01-20"
    }
  }
}
PAIR
sha256sum -c - <<SUMS
14cb612489e25c47e955d502b3b32288b40d0a1a61b68281a4b8961adca1d4ff  rulebook/pairs/$id1/1/bad.txt
84b8ece2972f2d049962c17f9db3f238bd6af5c93c7d04cf51b41a8fd74123f1  rulebook/pairs/$id1/1/good.txt
214b1026b93be598328d97a1411c637c300035110998ad6af9776327636d8d0f  rulebook/pairs/$id2/1/bad.json
582ba01fc50c638923fa953300aac07ea8d4e8acf95cda63e3995e52b1f781e3  rulebook/pairs/$id2/1/good.json
0f16322dd77add81840d526958cdc353f27ef06196653bd131e978ce8328cfe7  rulebook/pairs/$id2/2/bad.json
582ba01fc50c638923fa953300aac07ea8d4e8acf95cda63e3995e52b1f781e3  rulebook/pairs/$id2/2/good.json
SUMS

# 4. The fields of each line that the command does not write
node - "$id1" "$id2" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const rules = [{"statement":"Each line of the list of skipped tests gives the test, a reason, an owner and the day it ends.","mark":"skip-list","about":"A project that lists the tests it skips in .github/ci/allowed-skips.txt, so the rule that reads the list binds it.","paths":["**/.github/ci/allowed-skips.txt","**/.gragas/pin.json"],"definition":"The list is .github/ci/allowed-skips.txt, one skipped test a line: test id, reason, owner and day, parted by \" | \". A line that starts with # is a comment.","pairs":[{"number":1,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"__KEY___skip_unsaid","options":{"rego":"package gragas.__KEY___skip_unsaid\n\ndays := {\"01\": \"31\", \"02\": \"28\", \"03\": \"31\", \"04\": \"30\", \"05\": \"31\", \"06\": \"30\", \"07\": \"31\", \"08\": \"31\", \"09\": \"30\", \"10\": \"31\", \"11\": \"30\", \"12\": \"31\"}\n\nleap(year) if {\n\tyear % 4 == 0\n\tyear % 100 != 0\n}\n\nleap(year) if year % 400 == 0\n\nlast_of(year, month) := \"29\" if {\n\tmonth == \"02\"\n\tleap(year)\n} else := days[month]\n\nreal(d) if {\n\tis_string(d)\n\tregex.match(`^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$`, d)\n\tsubstring(d, 8, 2) <= last_of(to_number(substring(d, 0, 4)), substring(d, 5, 2))\n}\n\n# Only the document of the files' text is read.\nlisted(item) if {\n\tregex.match(`^([A-Za-z]:)?/.*/gragas-text\\.json$`, item.path)\n\tendswith(item.contents.path, \".github/ci/allowed-skips.txt\")\n}\n\nrows contains [item.contents.path, i + 1, split(line, \" | \")] if {\n\tsome item in input\n\tlisted(item)\n\tsome i, raw in split(item.contents.contents, \"\\n\")\n\tline := trim_space(raw)\n\tline != \"\"\n\tnot startswith(line, \"#\")\n}\n\nrows contains [item.contents.path, 1, []] if {\n\tsome item in input\n\tlisted(item)\n\titem.contents.binary == true\n}\n\nsaid(f) if {\n\tcount(f) >= 4\n\tevery x in f {\n\t\ttrim_space(x) != \"\"\n\t}\n\treal(trim_space(f[count(f) - 1]))\n}\n\ndeny contains {\"msg\": sprintf(\"__ID__: line %d needs: test id | reason | owner | YYYY-MM-DD\", [n]), \"file\": file} if {\n\tsome [file, n, f] in rows\n\tnot said(f)\n}\n","read":"lines"},"severity":"error","rung":1,"run_point":"commit","pair":1,"pair_path":".github/ci/allowed-skips.txt","misses":"Only .github/ci/allowed-skips.txt. Whether each skipped test is on the list, and whether its day has passed, are not read. A project with the mark and no such list is green. A project without the mark skip-list isn't judged."}]},{"statement":"Each entry of a list of exemptions or known failures gives a ticket and the day it ends.","mark":"exemption-lists","about":"A project that keeps lists of exemptions or known failures in JSON files, so the rule that reads them binds it.","paths":["**/*exemptions*.json","**/*known-failures*.json","**/.gragas/pin.json"],"definition":"A list is a JSON file with exemptions or known-failures in its name, and its entries stand under exemptions, exempt or known.","pairs":[{"number":1,"target":"config"},{"number":2,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"__KEY___entry_undated","options":{"rego":"package gragas.__KEY___entry_undated\n\ndays := {\"01\": \"31\", \"02\": \"28\", \"03\": \"31\", \"04\": \"30\", \"05\": \"31\", \"06\": \"30\", \"07\": \"31\", \"08\": \"31\", \"09\": \"30\", \"10\": \"31\", \"11\": \"30\", \"12\": \"31\"}\n\nleap(year) if {\n\tyear % 4 == 0\n\tyear % 100 != 0\n}\n\nleap(year) if year % 400 == 0\n\nlast_of(year, month) := \"29\" if {\n\tmonth == \"02\"\n\tleap(year)\n} else := days[month]\n\nreal(d) if {\n\tis_string(d)\n\tregex.match(`^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$`, d)\n\tsubstring(d, 8, 2) <= last_of(to_number(substring(d, 0, 4)), substring(d, 5, 2))\n}\n\nlisted contains [item.path, sprintf(\"%v\", [name]), e] if {\n\tsome item in input\n\tregex.match(`(exemptions|known-failures)[^/]*\\.json$`, item.path)\n\tsome key in [\"exemptions\", \"exempt\", \"known\"]\n\tsome name, e in item.contents[key]\n}\n\nfield(e, k) := object.get(e, k, \"\") if is_object(e)\n\nfield(e, _) := \"\" if not is_object(e)\n\ndeny contains {\"msg\": sprintf(\"__ID__: the exemption %s has no day it ends\", [name]), \"file\": file} if {\n\tsome [file, name, e] in listed\n\tnot real(field(e, \"expires\"))\n}\n"},"severity":"error","rung":1,"run_point":"commit","pair":1,"pair_path":"flags-exemptions.json","misses":"Only JSON files with exemptions or known-failures in their name, and the entries under exemptions, exempt or known. A file with no such key is not red. A reason and an owner are not asked, nor whether the ticket exists in the tracker. The ticket is the other entry's to ask for, and no entry reads whether the day has passed. A baseline of older entries is not read, so each of those is red. gragas itself fails a passed day only in gate/exemptions.json, where a project can move its list today. A file with such a name and key that is no list of exemptions is judged too. A skip of that file alone doesn't keep the run from being red: give the file another name, or leave the whole rule out with a reason. A project without the mark exemption-lists isn't judged."},{"tool":"conftest","target":"config","entry":"__KEY___entry_unticketed","options":{"rego":"package gragas.__KEY___entry_unticketed\n\nlisted contains [item.path, sprintf(\"%v\", [name]), e] if {\n\tsome item in input\n\tregex.match(`(exemptions|known-failures)[^/]*\\.json$`, item.path)\n\tsome key in [\"exemptions\", \"exempt\", \"known\"]\n\tsome name, e in item.contents[key]\n}\n\nfield(e, k) := object.get(e, k, \"\") if is_object(e)\n\nfield(e, _) := \"\" if not is_object(e)\n\nticketed(e) if {\n\tsome k in [\"ticket\", \"issue\", \"exit\"]\n\tv := field(e, k)\n\tis_string(v)\n\ttrim_space(v) != \"\"\n}\n\nticketed(e) if {\n\tsome k in [\"ticket\", \"issue\", \"exit\"]\n\tis_number(field(e, k))\n}\n\ndeny contains {\"msg\": sprintf(\"__ID__: the exemption %s names no ticket or exit\", [name]), \"file\": file} if {\n\tsome [file, name, e] in listed\n\tnot ticketed(e)\n}\n"},"severity":"error","rung":1,"run_point":"commit","pair":2,"pair_path":"flags-exemptions.json","misses":"Only JSON files with exemptions or known-failures in their name, and the entries under exemptions, exempt or known. A file with no such key is not red. A reason and an owner are not asked, nor whether the ticket exists in the tracker. The day is the other entry's to ask for, and no entry reads whether it has passed. A baseline of older entries is not read, so each of those is red. gragas itself fails a passed day only in gate/exemptions.json, where a project can move its list today. A file with such a name and key that is no list of exemptions is judged too. A skip of that file alone doesn't keep the run from being red: give the file another name, or leave the whole rule out with a reason. A project without the mark exemption-lists isn't judged."}]}];
const ids = process.argv.slice(2);
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const path = 'rulebook/base/gates/rules/exemptions.jsonl';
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
  rule.tags = ['base', 'gates', 'gates.exemptions', 'subject.checks'];
  rule.reasoning = {
    definition: want.definition,
    pros: ['An exception that nobody is to take away is seen when it is written.'],
    cons: ['Whether its day has passed is not read yet.'],
  };
  rule.pairs = want.pairs;
  const key = ids[i].replaceAll('.', '_');
  rule.bindings = JSON.parse(JSON.stringify(want.bindings).replaceAll('__ID__', ids[i]).replaceAll('__KEY__', key));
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
id1=$(id_of "Each line of the list of skipped tests gives the test, a reason, an owner and the day it ends.")
id2=$(id_of "Each entry of a list of exemptions or known failures gives a ticket and the day it ends.")
if grep -qF '"decision_id":"decide-trial-list-rules"' rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
node - "$id1" "$id2" <<'JS'
const fs = require('node:fs');
const row = {"cited_bindings":[],"cited_rules":[],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-trial-list-rules","position":null,"rejected":["The entries on gates.exemptions.4: a scope with these files would narrow its other bindings."],"text":"Two rules read the list of skipped tests and the lists of exemptions, each where the project declares its mark. They go to trial once the hosted run has proved every pair.","title":"The two list rules go to trial","who":"hand edit"};
row.cited_rules = process.argv.slice(2);
fs.appendFileSync('rulebook/decisions.jsonl', JSON.stringify(row) + '\n');
JS
gragas rule promote "$id1" --decision decide-trial-list-rules --apply
gragas rule promote "$id2" --decision decide-trial-list-rules --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
