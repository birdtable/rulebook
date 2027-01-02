# The four report rules: tests.selection.18, tests.selection.19, tests.selection.20, go.style.9.
# Run with bash from the root of the repository. "add" writes them, proposed, with their pairs. "promote" moves
# them to trial, and runs only after the hosted run has proved every pair. It stops at the first thing that
# isn't as expected.
set -euo pipefail

add() {
# The ids are checked before anything is written.
grep -qx 'tests\.selection\.17' rulebook/ids.lock || { echo 'tests.selection.17 is not there.' >&2; exit 1; }
grep -qx 'go\.style\.8' rulebook/ids.lock || { echo 'go.style.8 is not there.' >&2; exit 1; }
for id in tests.selection.18 tests.selection.19 tests.selection.20 go.style.9; do
  if grep -qxF "$id" rulebook/ids.lock; then echo "$id is taken." >&2; exit 1; fi
done

# 1. The tags, the two matchers and the four scopes
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const append = (file, rows, key) => {
  const path = 'rulebook/' + file;
  const text = fs.readFileSync(path, 'utf8');
  const held = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const row of rows) assert.ok(!held.some((h) => h[key] === row[key]), file + ' holds ' + row[key]);
  fs.writeFileSync(path, text + rows.map((r) => JSON.stringify(r) + '\n').join(''));
};
const rowsOf = (file) => fs.readFileSync('rulebook/' + file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
// Each tag takes the next free place of its dimension.
const places = new Map();
const placed = (tag) => {
  const d = tag.dimension_id;
  const last = places.get(d) ?? Math.max(0, ...rowsOf('tags.jsonl').filter((t) => t.dimension_id === d).map((t) => t.position));
  places.set(d, last + 1);
  return { description: tag.description, dimension_id: d, name: tag.name, position: last + 1, tag_id: tag.tag_id };
};
append('tags.jsonl', [
  { description: 'A program that writes the report of its Vitest tests, so the rule that reads it binds it.', dimension_id: 'mark', name: 'vitest-report', tag_id: 'vitest-report' },
  { description: 'A program that writes the report of its Playwright tests, so the rule that reads it binds it.', dimension_id: 'mark', name: 'playwright-report', tag_id: 'playwright-report' },
  { description: 'A program that runs tests with node --test and writes their report, so the rule that reads it binds it.', dimension_id: 'mark', name: 'node-test', tag_id: 'node-test' },
  { description: 'A Go program that writes the report of its tests, so the rule that reads it binds it.', dimension_id: 'mark', name: 'go-test-report', tag_id: 'go-test-report' },
].map(placed), 'tag_id');
// The four scopes take the next free ids.
const lastScope = Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2))));
const scoped = [["vitest-report",["**/package.json"]],["playwright-report",["**/package.json"]],["node-test",["**/package.json"]],["go-test-report",["**/go.mod"]]].map(([tag, paths], i) => ({ tag, paths, id: 's-' + (lastScope + i + 1) }));
// A scope's files are a path tag of its own.
append('tags.jsonl', scoped.map((x) => ({ description: x.paths.join(' '), dimension_id: 'path', tag_id: 'path.' + x.id })), 'tag_id');
append('tag_matchers.jsonl', scoped.flatMap((x) => x.paths.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + x.id }))), 'tag_id');
const words = (a) => a.map((w) => JSON.stringify(w)).join(' ');
append('scopes.jsonl', scoped.map((x) => ({ description: '[] [' + words(x.paths) + '] [' + words([x.tag.split('.').pop()]) + ']', scope_id: x.id })), 'scope_id');
append('scope_tags.jsonl', scoped.flatMap((x) => [x.tag, 'path.' + x.id].map((tag_id) => ({ is_excluded: false, scope_id: x.id, tag_id }))), 'scope_id');
JS

# 2. The rules, in the order that gives them these ids
gragas rule new --concern tests.selection --statement "Hold, in a project that declares vitest-report, a report of its last full run, in which tests ran and every one passed." --strength must --source own-book-rows-second --apply
gragas rule new --concern tests.selection --statement "Hold, in a project that declares playwright-report, a report of its last full run, in which tests ran and every one passed." --strength must --source own-book-rows-second --apply
gragas rule new --concern tests.selection --statement "Hold, in a project that declares node-test, a report of its last full node --test run, in which tests ran and every one passed." --strength must --source own-book-rows-second --apply
gragas rule new --concern go.style --statement "Hold, in a project that declares go-test-report, a report of its last full go test run, in which tests ran and every one passed." --strength must --source own-book-rows-second --apply
for id in tests.selection.18 tests.selection.19 tests.selection.20 go.style.9; do grep -qxF "$id" rulebook/ids.lock || { echo "$id was not given." >&2; exit 1; }; done

# 3. The pairs
mkdir -p rulebook/pairs/tests.selection.18/1 rulebook/pairs/tests.selection.18/2 rulebook/pairs/tests.selection.18/3 rulebook/pairs/tests.selection.19/1 rulebook/pairs/tests.selection.19/2 rulebook/pairs/tests.selection.19/3 rulebook/pairs/tests.selection.20/1 rulebook/pairs/tests.selection.20/2 rulebook/pairs/tests.selection.20/3 rulebook/pairs/tests.selection.20/4 rulebook/pairs/go.style.9/1 rulebook/pairs/go.style.9/2 rulebook/pairs/go.style.9/3 rulebook/pairs/go.style.9/4
cat > rulebook/pairs/tests.selection.18/1/bad.json <<'PAIR'
{"success":true,"numPassedTests":0,"numFailedTests":0,"numPendingTests":0,"numTodoTests":0,"numPendingTestSuites":0,"testResults":[{"name":"/work/tests/orders.test.ts","assertionResults":[]}]}
PAIR
cat > rulebook/pairs/tests.selection.18/1/good.json <<'PAIR'
{"success":true,"numPassedTests":2,"numFailedTests":0,"numPendingTests":0,"numTodoTests":0,"numPendingTestSuites":0,"testResults":[{"name":"/work/tests/orders.test.ts","assertionResults":[{"fullName":"orders in the database keeps an order","status":"passed"},{"fullName":"orders in the database reads it back","status":"passed"}]}]}
PAIR
cat > rulebook/pairs/tests.selection.18/2/bad.json <<'PAIR'
{"success":true,"numPassedTests":1,"numFailedTests":0,"numPendingTests":2,"numTodoTests":0,"numPendingTestSuites":0,"testResults":[{"name":"/work/tests/orders.test.ts","assertionResults":[{"fullName":"prices adds a line","status":"passed"},{"fullName":"orders in the database keeps an order","status":"pending"},{"fullName":"orders in the database reads it back","status":"pending"}]}]}
PAIR
cat > rulebook/pairs/tests.selection.18/2/good.json <<'PAIR'
{"success":true,"numPassedTests":2,"numFailedTests":0,"numPendingTests":0,"numTodoTests":0,"numPendingTestSuites":0,"testResults":[{"name":"/work/tests/orders.test.ts","assertionResults":[{"fullName":"orders in the database keeps an order","status":"passed"},{"fullName":"orders in the database reads it back","status":"passed"}]}]}
PAIR
cat > rulebook/pairs/tests.selection.18/3/bad.json <<'PAIR'
{"success":false,"numPassedTests":1,"numFailedTests":1,"numPendingTests":0,"numTodoTests":0,"numPendingTestSuites":0,"testResults":[{"name":"/work/tests/orders.test.ts","assertionResults":[{"fullName":"orders in the database keeps an order","status":"passed"},{"fullName":"orders in the database reads it back","status":"failed"}]}]}
PAIR
cat > rulebook/pairs/tests.selection.18/3/good.json <<'PAIR'
{"success":true,"numPassedTests":2,"numFailedTests":0,"numPendingTests":0,"numTodoTests":0,"numPendingTestSuites":0,"testResults":[{"name":"/work/tests/orders.test.ts","assertionResults":[{"fullName":"orders in the database keeps an order","status":"passed"},{"fullName":"orders in the database reads it back","status":"passed"}]}]}
PAIR
cat > rulebook/pairs/tests.selection.19/1/bad.json <<'PAIR'
{"stats":{"expected":0,"unexpected":0,"flaky":0,"skipped":0},"errors":[]}
PAIR
cat > rulebook/pairs/tests.selection.19/1/good.json <<'PAIR'
{"stats":{"expected":2,"unexpected":0,"flaky":0,"skipped":0},"errors":[]}
PAIR
cat > rulebook/pairs/tests.selection.19/2/bad.json <<'PAIR'
{"stats":{"expected":1,"unexpected":0,"flaky":0,"skipped":1},"errors":[]}
PAIR
cat > rulebook/pairs/tests.selection.19/2/good.json <<'PAIR'
{"stats":{"expected":2,"unexpected":0,"flaky":0,"skipped":0},"errors":[]}
PAIR
cat > rulebook/pairs/tests.selection.19/3/bad.json <<'PAIR'
{"stats":{"expected":1,"unexpected":1,"flaky":0,"skipped":0},"errors":[]}
PAIR
cat > rulebook/pairs/tests.selection.19/3/good.json <<'PAIR'
{"stats":{"expected":2,"unexpected":0,"flaky":0,"skipped":0},"errors":[]}
PAIR
cat > rulebook/pairs/tests.selection.20/1/bad.xml <<'PAIR'
<?xml version="1.0" encoding="utf-8"?>
<testsuites>
</testsuites>
PAIR
cat > rulebook/pairs/tests.selection.20/1/good.xml <<'PAIR'
<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="adds" time="0.001" classname="test" file="/work/tools/add.test.mjs"/>
</testsuites>
PAIR
cat > rulebook/pairs/tests.selection.20/2/bad.xml <<'PAIR'
<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="adds" time="0.001" classname="test" file="/work/tools/add.test.mjs"/>
	<testcase name="tools/empty.test.mjs" time="0.001" classname="test" file="/work/tools/empty.test.mjs"/>
</testsuites>
PAIR
cat > rulebook/pairs/tests.selection.20/2/good.xml <<'PAIR'
<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="adds" time="0.001" classname="test" file="/work/tools/add.test.mjs"/>
</testsuites>
PAIR
cat > rulebook/pairs/tests.selection.20/3/bad.xml <<'PAIR'
<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="adds" time="0.001" classname="test" file="/work/tools/add.test.mjs">
		<skipped type="skipped" message="true"/>
	</testcase>
</testsuites>
PAIR
cat > rulebook/pairs/tests.selection.20/3/good.xml <<'PAIR'
<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="adds" time="0.001" classname="test" file="/work/tools/add.test.mjs"/>
</testsuites>
PAIR
cat > rulebook/pairs/tests.selection.20/4/bad.xml <<'PAIR'
<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="adds" time="0.001" classname="test" file="/work/tools/add.test.mjs">
		<failure type="testCodeFailure" message="not equal"/>
	</testcase>
</testsuites>
PAIR
cat > rulebook/pairs/tests.selection.20/4/good.xml <<'PAIR'
<?xml version="1.0" encoding="utf-8"?>
<testsuites>
	<testcase name="adds" time="0.001" classname="test" file="/work/tools/add.test.mjs"/>
</testsuites>
PAIR
cat > rulebook/pairs/go.style.9/1/bad.json <<'PAIR'
[{"Action":"skip","Package":"example.com/shop"}]
PAIR
cat > rulebook/pairs/go.style.9/1/good.json <<'PAIR'
[{"Action":"run","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop"}]
PAIR
cat > rulebook/pairs/go.style.9/2/bad.json <<'PAIR'
[{"Action":"run","Package":"example.com/shop","Test":"TestAdd"},{"Action":"skip","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop"}]
PAIR
cat > rulebook/pairs/go.style.9/2/good.json <<'PAIR'
[{"Action":"run","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop"}]
PAIR
cat > rulebook/pairs/go.style.9/3/bad.json <<'PAIR'
[{"Action":"run","Package":"example.com/shop","Test":"TestAdd"},{"Action":"fail","Package":"example.com/shop","Test":"TestAdd"},{"Action":"fail","Package":"example.com/shop"}]
PAIR
cat > rulebook/pairs/go.style.9/3/good.json <<'PAIR'
[{"Action":"run","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop"}]
PAIR
cat > rulebook/pairs/go.style.9/4/bad.json <<'PAIR'
[{"Action":"run","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop","Test":"TestAdd"},{"Action":"run","Package":"example.com/shop","Test":"TestTake"}]
PAIR
cat > rulebook/pairs/go.style.9/4/good.json <<'PAIR'
[{"Action":"run","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop","Test":"TestAdd"},{"Action":"pass","Package":"example.com/shop"}]
PAIR
sha256sum -c - <<'SUMS'
7cc361ae389fcdc35369aa0cffb1a7c3de4271f740e7ba74977b4e835dacf084  rulebook/pairs/tests.selection.18/1/bad.json
5bbdceff5717a9d205974a9339a98d2f651956e4ce744001f74e9387f2fd58b6  rulebook/pairs/tests.selection.18/1/good.json
7fe9a5c0ff1a40959fca3017d428ee39382ad505b941bab556f6921d04762564  rulebook/pairs/tests.selection.18/2/bad.json
5bbdceff5717a9d205974a9339a98d2f651956e4ce744001f74e9387f2fd58b6  rulebook/pairs/tests.selection.18/2/good.json
cfd0d3724cff4f57c22aae2cabf0d5f959e6d6d0e195dcff13e2a79ed5ef93ac  rulebook/pairs/tests.selection.18/3/bad.json
5bbdceff5717a9d205974a9339a98d2f651956e4ce744001f74e9387f2fd58b6  rulebook/pairs/tests.selection.18/3/good.json
32c97c8fba1aa4b268f0e5e45595f3cf44a5f428e4af347de2420819f8af1e08  rulebook/pairs/tests.selection.19/1/bad.json
602f613f5ce56b75d031be6bac99dd76d17d2cad08ef4d18f69f05ad1be31fcd  rulebook/pairs/tests.selection.19/1/good.json
ca91f5e1112b04d5666231b8c239194d2b2f21a39dc56546d3073f3516c9446e  rulebook/pairs/tests.selection.19/2/bad.json
602f613f5ce56b75d031be6bac99dd76d17d2cad08ef4d18f69f05ad1be31fcd  rulebook/pairs/tests.selection.19/2/good.json
f3f662c614ca2ce2adedb198580ec8bda1e40bf25a62a6ce5f83f2e5c6076920  rulebook/pairs/tests.selection.19/3/bad.json
602f613f5ce56b75d031be6bac99dd76d17d2cad08ef4d18f69f05ad1be31fcd  rulebook/pairs/tests.selection.19/3/good.json
f9fe4752344d1925e92e93ff15eac8d21359712d0963eff995a8aa6f82dbb310  rulebook/pairs/tests.selection.20/1/bad.xml
91f70e7b1dd0eb9319017cacabb62eb3d776b97374cc8e157e69e9804c3ad1d8  rulebook/pairs/tests.selection.20/1/good.xml
2835d01bb5a7ed42ef14d0bc555d2eb9e9dabe0366a97a3173cabc738750bcac  rulebook/pairs/tests.selection.20/2/bad.xml
91f70e7b1dd0eb9319017cacabb62eb3d776b97374cc8e157e69e9804c3ad1d8  rulebook/pairs/tests.selection.20/2/good.xml
3e710724371a38a383fed83eba24a4cc71fe476da9522a244da2c438c29401ec  rulebook/pairs/tests.selection.20/3/bad.xml
91f70e7b1dd0eb9319017cacabb62eb3d776b97374cc8e157e69e9804c3ad1d8  rulebook/pairs/tests.selection.20/3/good.xml
a013e6d4fe9e89489f2b72fb990ebdfae7554ac32cb9aaf0f37b58016ce03110  rulebook/pairs/tests.selection.20/4/bad.xml
91f70e7b1dd0eb9319017cacabb62eb3d776b97374cc8e157e69e9804c3ad1d8  rulebook/pairs/tests.selection.20/4/good.xml
669f45b0004bd77f476a26d530569d942c3b240296b64e176777758c7fddb66b  rulebook/pairs/go.style.9/1/bad.json
694d33326ef055cd6aeb59e757ecf021cd78a2651bb8419c68e9ce2caa0fe83d  rulebook/pairs/go.style.9/1/good.json
ae749214c43806bc3ea9e32a0e8fd4c7dc33a82a74aff170519915f66d04e04c  rulebook/pairs/go.style.9/2/bad.json
694d33326ef055cd6aeb59e757ecf021cd78a2651bb8419c68e9ce2caa0fe83d  rulebook/pairs/go.style.9/2/good.json
f65653425b069c17d21ed673bb1e57507264f697b2b102290cddb6ee6dcb5926  rulebook/pairs/go.style.9/3/bad.json
694d33326ef055cd6aeb59e757ecf021cd78a2651bb8419c68e9ce2caa0fe83d  rulebook/pairs/go.style.9/3/good.json
f236864eb1cf7c13e120ea64fc2984bef6f65915263431b698bf2717084dc8f9  rulebook/pairs/go.style.9/4/bad.json
694d33326ef055cd6aeb59e757ecf021cd78a2651bb8419c68e9ce2caa0fe83d  rulebook/pairs/go.style.9/4/good.json
SUMS

# 4. The fields of each line that the command does not write
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const rules = [{"id":"tests.selection.18","concern":"tests.selection","statement":"Hold, in a project that declares vitest-report, a report of its last full run, in which tests ran and every one passed.","scope":"vitest-report","paths":["**/package.json"],"pairs":[{"number":1,"target":"config"},{"number":2,"target":"config"},{"number":3,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"tests_vitest_ran_none","options":{"rego":"package gragas.tests_vitest_ran_none\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-vitest.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.18: the Vitest report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nstatuses(report) := [object.get(a, \"status\", \"none\") |\n\tsome f in report.testResults\n\tsome a in f.assertionResults\n]\n\nran(report) if {\n\tsome s in statuses(report)\n\ts in {\"passed\", \"failed\"}\n}\n\ndeny contains {\"msg\": \"tests.selection.18: the Vitest report says no test ran\", \"file\": item.path} if {\n\tsome item in mine\n\tnot ran(item.contents)\n}\n","report":"vitest"},"severity":"error","rung":1,"run_point":"push","pair":1,"pair_path":"report-vitest.json","misses":"The project's own line writes reports/vitest.json with every suite in it, a database suite with its variable set. A run narrowed to some files or tests stays green. One report is read, at that path. A project that drops the mark drops the check. An error outside a test is not in the report. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_vitest_skipped","options":{"rego":"package gragas.tests_vitest_skipped\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-vitest.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.18: the Vitest report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nstatuses(report) := [object.get(a, \"status\", \"none\") |\n\tsome f in report.testResults\n\tsome a in f.assertionResults\n]\n\nwhole(report) if {\n\treport.numPendingTests == 0\n\treport.numTodoTests == 0\n\treport.numPendingTestSuites == 0\n\tevery s in statuses(report) {\n\t\ts in {\"passed\", \"failed\"}\n\t}\n}\n\ndeny contains {\"msg\": \"tests.selection.18: the Vitest report says a test or a suite was skipped or is to do\", \"file\": item.path} if {\n\tsome item in mine\n\tnot whole(item.contents)\n}\n","report":"vitest"},"severity":"error","rung":1,"run_point":"push","pair":2,"pair_path":"report-vitest.json","misses":"The project's own line writes reports/vitest.json with every suite in it, a database suite with its variable set. A run narrowed to some files or tests stays green. One report is read, at that path. A project that drops the mark drops the check. An error outside a test is not in the report. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_vitest_failed","options":{"rego":"package gragas.tests_vitest_failed\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-vitest.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.18: the Vitest report is not there exactly once\", \"file\": at} if count(paths) != 1\n\npassed(report) if report.success == true\n\ndeny contains {\"msg\": \"tests.selection.18: the Vitest report says the run failed\", \"file\": item.path} if {\n\tsome item in mine\n\tnot passed(item.contents)\n}\n","report":"vitest"},"severity":"error","rung":1,"run_point":"push","pair":3,"pair_path":"report-vitest.json","misses":"The project's own line writes reports/vitest.json with every suite in it, a database suite with its variable set. A run narrowed to some files or tests stays green. One report is read, at that path. A project that drops the mark drops the check. An error outside a test is not in the report. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."}],"go":false},{"id":"tests.selection.19","concern":"tests.selection","statement":"Hold, in a project that declares playwright-report, a report of its last full run, in which tests ran and every one passed.","scope":"playwright-report","paths":["**/package.json"],"pairs":[{"number":1,"target":"config"},{"number":2,"target":"config"},{"number":3,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"tests_playwright_ran_none","options":{"rego":"package gragas.tests_playwright_ran_none\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-playwright.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.19: the Playwright report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nran(report) if report.stats.expected + report.stats.unexpected + report.stats.flaky > 0\n\ndeny contains {\"msg\": \"tests.selection.19: the Playwright report says no test ran\", \"file\": item.path} if {\n\tsome item in mine\n\tnot ran(item.contents)\n}\n","report":"playwright"},"severity":"error","rung":1,"run_point":"push","pair":1,"pair_path":"report-playwright.json","misses":"The project's own line writes reports/playwright.json. A run narrowed to some files or tests stays green, and an exact count of tests is the project's own line. One report is read, at that path. A project that drops the mark drops the check. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_playwright_skipped","options":{"rego":"package gragas.tests_playwright_skipped\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-playwright.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.19: the Playwright report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nwhole(report) if report.stats.skipped == 0\n\ndeny contains {\"msg\": \"tests.selection.19: the Playwright report says a test was skipped\", \"file\": item.path} if {\n\tsome item in mine\n\tnot whole(item.contents)\n}\n","report":"playwright"},"severity":"error","rung":1,"run_point":"push","pair":2,"pair_path":"report-playwright.json","misses":"The project's own line writes reports/playwright.json. A run narrowed to some files or tests stays green, and an exact count of tests is the project's own line. One report is read, at that path. A project that drops the mark drops the check. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_playwright_failed","options":{"rego":"package gragas.tests_playwright_failed\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-playwright.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.19: the Playwright report is not there exactly once\", \"file\": at} if count(paths) != 1\n\npassed(report) if {\n\treport.stats.unexpected == 0\n\treport.stats.flaky == 0\n\treport.errors == []\n}\n\ndeny contains {\"msg\": \"tests.selection.19: the Playwright report says a test failed or was flaky, or the run had an error\", \"file\": item.path} if {\n\tsome item in mine\n\tnot passed(item.contents)\n}\n","report":"playwright"},"severity":"error","rung":1,"run_point":"push","pair":3,"pair_path":"report-playwright.json","misses":"The project's own line writes reports/playwright.json. A run narrowed to some files or tests stays green, and an exact count of tests is the project's own line. One report is read, at that path. A project that drops the mark drops the check. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."}],"go":false},{"id":"tests.selection.20","concern":"tests.selection","statement":"Hold, in a project that declares node-test, a report of its last full node --test run, in which tests ran and every one passed.","scope":"node-test","paths":["**/package.json"],"pairs":[{"number":1,"target":"config"},{"number":2,"target":"config"},{"number":3,"target":"config"},{"number":4,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"tests_node_ran_none","options":{"rego":"package gragas.tests_node_ran_none\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-node.xml\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.20: the Node test report is not there exactly once\", \"file\": at} if count(paths) != 1\n\n# One element stands as it is, more of one name as an array.\nis_case(p, v) if {\n\tp[count(p) - 1] == \"testcase\"\n\tnot is_array(v)\n}\n\nis_case(p, _) if {\n\tp[count(p) - 2] == \"testcase\"\n\tis_number(p[count(p) - 1])\n}\n\ncases contains [item.path, p, v] if {\n\tsome item in mine\n\twalk(item.contents, [p, v])\n\tis_case(p, v)\n}\n\ndeny contains {\"msg\": \"tests.selection.20: the Node test report holds no test\", \"file\": path} if {\n\tsome path in paths\n\tcount(cases) == 0\n}\n","report":"node"},"severity":"error","rung":1,"run_point":"push","pair":1,"pair_path":"report-node.xml","misses":"The project's own line writes reports/node.xml. A run narrowed to some files stays green. The report cannot tell an empty describe from a test. A report that names no test's file is not held for a file that ran nothing. One report is read, at that path. A project that drops the mark drops the check. With no package.json these entries name no file: the run is then red for that, unless another policy of the run names one. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_node_file_ran_none","options":{"rego":"package gragas.tests_node_file_ran_none\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-node.xml\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.20: the Node test report is not there exactly once\", \"file\": at} if count(paths) != 1\n\n# One element stands as it is, more of one name as an array.\nis_case(p, v) if {\n\tp[count(p) - 1] == \"testcase\"\n\tnot is_array(v)\n}\n\nis_case(p, _) if {\n\tp[count(p) - 2] == \"testcase\"\n\tis_number(p[count(p) - 1])\n}\n\ncases contains [item.path, p, v] if {\n\tsome item in mine\n\twalk(item.contents, [p, v])\n\tis_case(p, v)\n}\n\n# A file that ran no test is a test case of its own name.\nits_own(name, file) if file == name\n\nits_own(name, file) if endswith(file, sprintf(\"/%s\", [name]))\n\nits_own(name, file) if endswith(file, sprintf(\"\\\\%s\", [name]))\n\ndeny contains {\"msg\": sprintf(\"tests.selection.20: the file %s reported no test\", [c[\"-name\"]]), \"file\": path} if {\n\tsome [path, _, c] in cases\n\tits_own(c[\"-name\"], c[\"-file\"])\n}\n","report":"node"},"severity":"error","rung":1,"run_point":"push","pair":2,"pair_path":"report-node.xml","misses":"The project's own line writes reports/node.xml. A run narrowed to some files stays green. The report cannot tell an empty describe from a test. A report that names no test's file is not held for a file that ran nothing. One report is read, at that path. A project that drops the mark drops the check. With no package.json these entries name no file: the run is then red for that, unless another policy of the run names one. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_node_skipped","options":{"rego":"package gragas.tests_node_skipped\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-node.xml\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.20: the Node test report is not there exactly once\", \"file\": at} if count(paths) != 1\n\ndeny contains {\"msg\": \"tests.selection.20: the Node test report holds a skipped or todo test\", \"file\": item.path} if {\n\tsome item in mine\n\twalk(item.contents, [p, _])\n\tsome word in {\"skipped\"}\n\tp[count(p) - 1] == word\n}\n","report":"node"},"severity":"error","rung":1,"run_point":"push","pair":3,"pair_path":"report-node.xml","misses":"The project's own line writes reports/node.xml. A run narrowed to some files stays green. The report cannot tell an empty describe from a test. A report that names no test's file is not held for a file that ran nothing. One report is read, at that path. A project that drops the mark drops the check. With no package.json these entries name no file: the run is then red for that, unless another policy of the run names one. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_node_failed","options":{"rego":"package gragas.tests_node_failed\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-node.xml\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"tests.selection.20: the Node test report is not there exactly once\", \"file\": at} if count(paths) != 1\n\ndeny contains {\"msg\": \"tests.selection.20: the Node test report holds a failure or an error\", \"file\": item.path} if {\n\tsome item in mine\n\twalk(item.contents, [p, _])\n\tsome word in {\"failure\", \"error\"}\n\tp[count(p) - 1] == word\n}\n","report":"node"},"severity":"error","rung":1,"run_point":"push","pair":4,"pair_path":"report-node.xml","misses":"The project's own line writes reports/node.xml. A run narrowed to some files stays green. The report cannot tell an empty describe from a test. A report that names no test's file is not held for a file that ran nothing. One report is read, at that path. A project that drops the mark drops the check. With no package.json these entries name no file: the run is then red for that, unless another policy of the run names one. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."}],"go":false},{"id":"go.style.9","concern":"go.style","statement":"Hold, in a project that declares go-test-report, a report of its last full go test run, in which tests ran and every one passed.","scope":"go-test-report","paths":["**/go.mod"],"pairs":[{"number":1,"target":"config"},{"number":2,"target":"config"},{"number":3,"target":"config"},{"number":4,"target":"config"}],"bindings":[{"tool":"conftest","target":"config","entry":"tests_go_ran_none","options":{"rego":"package gragas.tests_go_ran_none\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-go.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"go.style.9: the Go test report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nevents := [item.contents | some item in mine]\n\nran if {\n\tsome e in events\n\te.Action in {\"pass\", \"fail\"}\n\te.Test\n}\n\ndeny contains {\"msg\": \"go.style.9: the Go test report says no test ran\", \"file\": path} if {\n\tsome path in paths\n\tnot ran\n}\n","report":"go","read":"lines"},"severity":"error","rung":1,"run_point":"push","pair":1,"pair_path":"report-go.json","misses":"The project's own line writes reports/go.json with go test -json. A run narrowed to some packages or tests stays green, and a short run is the project's own line. One report is read, at that path. A project that drops the mark drops the check. A package that never started can't be seen. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_go_skipped","options":{"rego":"package gragas.tests_go_skipped\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-go.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"go.style.9: the Go test report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nevents := [item.contents | some item in mine]\n\ndeny contains {\"msg\": sprintf(\"go.style.9: skipped: %s %s\", [e.Package, e.Test]), \"file\": path} if {\n\tsome path in paths\n\tsome e in events\n\te.Action == \"skip\"\n\te.Test\n}\n","report":"go","read":"lines"},"severity":"error","rung":1,"run_point":"push","pair":2,"pair_path":"report-go.json","misses":"The project's own line writes reports/go.json with go test -json. A run narrowed to some packages or tests stays green, and a short run is the project's own line. One report is read, at that path. A project that drops the mark drops the check. A package that never started can't be seen. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_go_failed","options":{"rego":"package gragas.tests_go_failed\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-go.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"go.style.9: the Go test report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nevents := [item.contents | some item in mine]\n\ndeny contains {\"msg\": sprintf(\"go.style.9: failed: %s %s\", [e.Package, object.get(e, \"Test\", \"\")]), \"file\": path} if {\n\tsome path in paths\n\tsome e in events\n\te.Action == \"fail\"\n}\n","report":"go","read":"lines"},"severity":"error","rung":1,"run_point":"push","pair":3,"pair_path":"report-go.json","misses":"The project's own line writes reports/go.json with go test -json. A run narrowed to some packages or tests stays green, and a short run is the project's own line. One report is read, at that path. A project that drops the mark drops the check. A package that never started can't be seen. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."},{"tool":"conftest","target":"config","entry":"tests_go_cut_off","options":{"rego":"package gragas.tests_go_cut_off\n\n# The report is taken by its whole path, which no file git tracks has.\nmine contains item if {\n\tsome item in input\n\tregex.match(`^([A-Za-z]:)?/`, item.path)\n\tendswith(item.path, \"/report-go.json\")\n}\n\npaths := {item.path | some item in mine}\n\nat := min({item.path | some item in input; not endswith(item.path, \"/gragas-text.json\")})\n\ndeny contains {\"msg\": \"go.style.9: the Go test report is not there exactly once\", \"file\": at} if count(paths) != 1\n\nevents := [item.contents | some item in mine]\n\nstarted contains [e.Package, object.get(e, \"Test\", \"\")] if {\n\tsome e in events\n\te.Action in {\"start\", \"run\"}\n}\n\nended contains [e.Package, object.get(e, \"Test\", \"\")] if {\n\tsome e in events\n\te.Action in {\"pass\", \"fail\", \"skip\"}\n}\n\ndeny contains {\"msg\": sprintf(\"go.style.9: started and never ended, so the report is cut off: %s\", [concat(\" \", key)]), \"file\": path} if {\n\tsome path in paths\n\tsome key in started - ended\n}\n","report":"go","read":"lines"},"severity":"error","rung":1,"run_point":"push","pair":4,"pair_path":"report-go.json","misses":"The project's own line writes reports/go.json with go test -json. A run narrowed to some packages or tests stays green, and a short run is the project's own line. One report is read, at that path. A project that drops the mark drops the check. A package that never started can't be seen. It doesn't see a deletion or a rename git was told of, a file with a kept time, or a report from a cache or an artifact, and a run narrowed to some tests or packages can stay green. The report is the word of the project's own line. The CI job runs the tests before the gate, in the same job, and nothing here reads that it does."}],"go":true}];
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
const books = ['rulebook/base', 'rulebook/lang'].flatMap(walk).filter((p) => p.endsWith('.jsonl'));
for (const want of rules) {
  const path = books.find((p) => fs.readFileSync(p, 'utf8').includes('"id":"' + want.id + '"'));
  assert.ok(path, want.id);
  const rows = fs.readFileSync(path, 'utf8').split('\n').filter(Boolean);
  const at = rows.findIndex((l) => JSON.parse(l).id === want.id);
  const rule = JSON.parse(rows[at]);
  assert.equal(rule.statement, want.statement);
  assert.equal((rule.bindings ?? []).length, 0);
  rule.files = ['repository'];
  const own = fs.readFileSync('rulebook/scope_tags.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((t) => t.tag_id === want.scope);
  assert.equal(own.length, 1, want.scope);
  rule.scopes = [own[0].scope_id];
  rule.tags = want.go ? ['go', 'go.style', 'lang', 'subject.testing'] : ['base', 'tests', 'tests.selection', 'subject.checks', 'subject.testing'];
  rule.reasoning = {
    definition: "The script that runs the policies asks for the report, and is red where it is absent, empty, in git or older than a file of the project. Each entry reads it for one reason. What the report says is not re-run: the project's own line writes it before the gate.",
    pros: ["A run that skipped, ran nothing or failed is read from what the runner wrote, not from the command's text."],
    cons: ["Every gate that reads it needs the full run before it, on the same files."],
  };
  rule.pairs = want.pairs;
  rule.bindings = want.bindings;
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
for id in tests.selection.18 tests.selection.19 tests.selection.20 go.style.9; do grep -qxF "$id" rulebook/ids.lock || { echo "$id is not there: run add first." >&2; exit 1; }; done
if grep -qF '"decision_id":"decide-trial-report-rules"' rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
cat >> rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["tests.selection.18","tests.selection.19","tests.selection.20","go.style.9"],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-02","decision_id":"decide-trial-report-rules","position":null,"rejected":["One entry a runner: a binding holds one pair, so the reasons it does not show would be shown by nobody."],"text":"Four rules read the report a test runner writes, one rule a runner, each entry with a pair of its own. They go to trial once the hosted run has proved every pair.","title":"The four report rules go to trial","who":"hand edit"}
ROW
gragas rule promote tests.selection.18 --decision decide-trial-report-rules --apply
gragas rule promote tests.selection.19 --decision decide-trial-report-rules --apply
gragas rule promote tests.selection.20 --decision decide-trial-report-rules --apply
gragas rule promote go.style.9 --decision decide-trial-report-rules --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
