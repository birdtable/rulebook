# Adds one proposed rule, tests.admission.15, with its two pairs and entries, and one sentence to the
# misses line of code.format.2. Run with bash from the root of the repository. It stops at the first
# thing that isn't as expected.
set -euo pipefail

once() { # file text: the text stands on exactly one line
  test "$(grep -cF -- "$2" "$1")" = 1 || { echo "not exactly once in $1: $2" >&2; exit 1; }
}
swap() { # file old new
  once "$1" "$2"
  OLD="$2" NEW="$3" perl -i -pe 's/\Q$ENV{OLD}\E/$ENV{NEW}/' "$1"
  once "$1" "$3"
}

# The id is checked before anything is written.
grep -qx 'tests\.admission\.14' rulebook/ids.lock || { echo 'tests.admission.14 is not there.' >&2; exit 1; }
if grep -qx 'tests\.admission\.15' rulebook/ids.lock; then echo 'tests.admission.15 is taken.' >&2; exit 1; fi
book=rulebook/base/tests/rules/admission.jsonl

# 1. The rule
STATEMENT="Assert the error's code wherever a test asserts that a response's status is 401 or 403."
export STATEMENT
gragas rule new --concern tests.admission --statement "$STATEMENT" --strength must --source own-book-rows-second --apply
once "$book" '"id":"tests.admission.15"'

# 2. Its pairs
mkdir -p rulebook/pairs/tests.admission.15/1 rulebook/pairs/tests.admission.15/2
cat > rulebook/pairs/tests.admission.15/1/bad.ts <<'PAIR'
import { expect, test } from "@playwright/test";
import { readReport } from "./report";

test.describe("reading a report", () => {
  test("a caller with no role reads no report", async () => {
    const res = await readReport({ role: undefined });
    expect(res.status).toBe(403);
    const { code } = await res.json();
    expect(code).toBe("no_role");
  });

  test("a guest reads no report", async () => {
    const res = await readReport({ role: "guest" });
    expect(res.status).toBe(403);
  });
});
PAIR
cat > rulebook/pairs/tests.admission.15/1/good.ts <<'PAIR'
import { expect, test } from "@playwright/test";
import { readReport } from "./report";

test.describe("reading a report", () => {
  test("a caller with no role reads no report", async () => {
    const res = await readReport({ role: undefined });
    expect(res.status).toBe(403);
    const { code } = await res.json();
    expect(code).toBe("no_role");
  });

  test("a guest reads no report", async () => {
    const res = await readReport({ role: "guest" });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "no_role" });
  });
});
PAIR
cat > rulebook/pairs/tests.admission.15/2/bad.mjs <<'PAIR'
import assert from "node:assert/strict";
import { test } from "node:test";
import { readReport } from "./report.mjs";

test("an expired session reads no report", async () => {
  const res = await readReport({ session: "expired" });
  assert.equal(res.status, 401);
});
PAIR
cat > rulebook/pairs/tests.admission.15/2/good.mjs <<'PAIR'
import assert from "node:assert/strict";
import { test } from "node:test";
import { readReport } from "./report.mjs";

test("an expired session reads no report", async () => {
  const res = await readReport({ session: "expired" });
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.code, "session_expired");
});
PAIR
sha256sum -c <<'SUMS'
f7bc2f13ec15cf1400ead0c7435547133250a530860f68b7b241a1957a06b3c5  rulebook/pairs/tests.admission.15/1/bad.ts
c47a9ec5064b319fc96ac121bdc13294dbc4e419135b2d29fc4e1edeb2390e04  rulebook/pairs/tests.admission.15/1/good.ts
f9224049ecb1852c1fb2d7ad5584ea82f419625fcd8b9ba3c5b5f7c2c4d131e0  rulebook/pairs/tests.admission.15/2/bad.mjs
211596ede9b23e7a68ef6fd9222db5504e313dbac6837c855d05719e49c331bc  rulebook/pairs/tests.admission.15/2/good.mjs
SUMS

# 3. The fields of its line that the command does not write
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = 'rulebook/base/tests/rules/admission.jsonl';
const value = {"all":[{"kind":"call_expression"},{"any":[{"all":[{"has":{"field":"arguments","has":{"kind":"number","regex":"^40[13]$"}}},{"has":{"field":"function","any":[{"regex":"^expect\\([\\s\\S]*\\.(status|statusCode)\\b[\\s\\S]*\\)\\.(toBe|toEqual|toStrictEqual)$"},{"regex":"\\.(toHaveStatus|expect)$"}]}}]},{"all":[{"has":{"field":"function","regex":"^assert\\.(equal|strictEqual)$"}},{"has":{"field":"arguments","all":[{"has":{"kind":"number","regex":"^40[13]$"}},{"has":{"regex":"\\.(status|statusCode)(\\(\\))?$"}}]}}]}]},{"inside":{"stopBy":"end","kind":"call_expression","has":{"field":"function","regex":"^(test|it)(\\.[A-Za-z]+)*$"},"not":{"has":{"field":"function","regex":"\\.describe\\b"}}}},{"not":{"inside":{"stopBy":"end","all":[{"kind":"call_expression"},{"has":{"field":"function","regex":"^(test|it)(\\.[A-Za-z]+)*$"}},{"not":{"has":{"field":"function","regex":"\\.describe\\b"}}},{"has":{"stopBy":"end","any":[{"kind":"property_identifier","regex":"^(code|errorCode|error_code)$"},{"kind":"shorthand_property_identifier","regex":"^(code|errorCode|error_code)$"},{"kind":"shorthand_property_identifier_pattern","regex":"^(code|errorCode|error_code)$"},{"kind":"string_fragment","regex":"^([A-Za-z_]+\\.)*(code|errorCode|error_code)$"}]}}]}}}]};
const misses = "Only a 401 or 403 written as a number, in expect(…status…).toBe, toEqual, toStrictEqual, toHaveStatus, a request's .expect and assert.equal or strictEqual, inside test or it. Any key or path named code, errorCode or error_code in the same test counts, whatever it is compared with. A status kept in a constant, a helper that asserts for the test and a table of cases are not seen. Nor is a .tsx file or expect.soft.";
const message = "tests.admission.15: a 401 or 403 asserted without the error's code; two refusals share one status (rulebook base/tests, admission)";
const entry = (entry, language, ext, pair, pair_path) => ({
  tool: 'ast-grep', target: 'source', entry, value, severity: 'error', rung: 2, run_point: 'commit', pair, pair_path, misses,
  options: { files: [`**/*.{test,spec}.${ext}`, `**/{test,tests,e2e}/**/*.${ext}`], language, message },
});
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const rows = fs.readFileSync(path, 'utf8').split('\n').filter(Boolean);
const at = rows.findIndex((l) => JSON.parse(l).id === 'tests.admission.15');
const rule = JSON.parse(rows[at]);
assert.equal(rule.statement, process.env.STATEMENT);
assert.equal((rule.pairs ?? []).length, 0);
assert.equal((rule.bindings ?? []).length, 0);
rule.files = ['**/*_test.go', '**/*.test.*', '**/*.spec.*', '**/test_*.py'];
rule.tags = ['base', 'tests', 'tests.admission', 'subject.testing'];
rule.reasoning = {
  definition: "A service answers 401 and 403 for several different refusals, and the error's code says which one it was. A test that reads the status alone passes when the request is refused for another reason than the one it is about.",
  pros: ["The status and the missing code both stand in the test's source, so a linter finds the place."],
  cons: ['A service whose refusals carry no code has to add one before its tests can assert it.'],
};
rule.pairs = [{ number: 1, target: 'source' }, { number: 2, target: 'source' }];
rule.bindings = [
  entry('tests-admission-15-status-code', 'typescript', '{ts,mts,cts}', 1, 'src/report.test.ts'),
  entry('tests-admission-15-status-code-js', 'javascript', '{js,jsx,mjs,cjs}', 2, 'src/report.test.mjs'),
];
assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
rows[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
fs.writeFileSync(path, rows.map((l) => l + '\n').join(''));
JS

# 4. code.format.2 says what no lint run reads
swap rulebook/base/code/rules/format.jsonl \
  "other languages' analysis is not checked here." \
  "other languages' analysis is not checked here. A Go file behind a build tag that no lint run names is read by neither, and nothing says so: the shared configuration names no tag, so a project with such a tag lints again with --build-tags for it in its own gate."

# 5. The decision row, then the whole book
cat >> rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["tests.admission.15"],"cited_sources":["own-book-rows-second"],"decided_on":"2027-01-01","decision_id":"decide-new-tests-admission-15","position":null,"rejected":["A review question alone: the status and the missing code both stand in the test's source."],"text":"A 401 or a 403 is answered for several causes, so a test that asserts the status alone stays green when the request is refused for the wrong one. The rule asks for the error's code beside it. A lint rule reads TypeScript and JavaScript tests.","title":"tests.admission.15 enters the book as proposed","who":"hand edit"}
ROW
gragas validate --apply
gragas validate
git status --short
git diff --stat
