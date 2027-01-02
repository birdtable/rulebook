# react.testing.1 read for the nuqs testing adapter too, and for namespace imports and re-exports, in the files its
# entries already read. The rule is active; no status moves. Run with bash from the
# root of the repository. "add" writes the source, the edit and the pairs. "promote" writes the decision and runs only after the hosted run has proved the pairs. It stops at the
# first thing that isn't as expected.
set -euo pipefail

add() {
if grep -qF 'withNuqsTestingAdapter' rulebook/framework/react/rules/testing.jsonl; then echo 'The names are there already.' >&2; exit 1; fi

gragas source new --slug nuqs-testing --source-kind vendor-document --title 'nuqs: Testing' \
  --locator 'url:https://nuqs.dev/docs/testing' --apply

node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const book = 'rulebook/framework/react/rules/testing.jsonl';
const lines = fs.readFileSync(book, 'utf8').split('\n').filter(Boolean);
const at = lines.findIndex((l) => JSON.parse(l).id === 'react.testing.1');
assert.ok(at >= 0);
const rule = JSON.parse(lines[at]);
assert.equal(JSON.stringify(rule), lines[at], 'the line has another form');
assert.equal(rule.status, 'active');
const once = (text, from, to) => {
  assert.equal(text.split(from).length, 2, 'not there exactly once: ' + from);
  return text.split(from).join(to);
};
const entries = rule.bindings.filter((b) => b.entry.startsWith('react-testing-1-memory-router'));
assert.equal(entries.length, 6);
for (const b of entries) {
  const named = once(b.value.has.regex, '|createMemoryRouter)', '|createMemoryRouter|NuqsTestingAdapter|withNuqsTestingAdapter)');
  const from = once(b.value.inside.has.regex, '|react-router(-dom)?)', '|react-router(-dom)?|nuqs/adapters/testing)');
  const source = { field: 'source', regex: from };
  const within = (kind) => ({ kind, has: source, stopBy: 'end' });
  b.value = { any: [
    { kind: 'import_specifier', has: { field: 'name', regex: named }, inside: within('import_statement') },
    { kind: 'namespace_import', inside: within('import_statement') },
    { kind: 'export_specifier', has: { field: 'name', regex: named }, inside: within('export_statement') },
    { kind: 'export_statement', has: source, not: { has: { kind: 'export_clause' } } },
  ] };
  b.misses = 'Reads the named imports and re-exports of these names, and a namespace import or a re-export of all from the router packages and the testing adapter. A default import, a dynamic import and a require call pass. Whether specs and stories render through one harness, stories share providers and the harness registers router types is not checked.';
  b.options.message = 'react.testing.1: take the memory router or the testing adapter from the test harness (rulebook framework/react, testing)';
}
rule.reasoning.definition = once(rule.reasoning.definition, 'Registration of the router types',
  'A URL state library\'s testing adapter stands in for the router\'s address, so it is built in the harness too. Registration of the router types');
const cons = rule.reasoning.cons.filter((c) => /namespace import/.test(c));
assert.equal(cons.length, 1, 'one cons line speaks of a namespace import');
rule.reasoning.cons[rule.reasoning.cons.indexOf(cons[0])] = 'A default import, a dynamic import and a require of these packages pass. A namespace import of a router package is refused in a spec even where it takes nothing of the memory router.';
const stale = rule.reasoning.cons.findIndex((c) => c.startsWith('Nothing holds the entry to tests:'));
assert.ok(stale >= 0, 'the cons line on tests is not there');
rule.reasoning.cons[stale] = 'The entries read specs, stories and test folders alone, so a memory router in application code is not judged.';
rule.sources.push({ ref: 'nuqs-testing', where: 'the testing adapter sets the initial search params and asserts on URL changes in tests', backs: 'statement' });
assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
lines[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
fs.writeFileSync(book, lines.map((l) => l + '\n').join(''));
JS

# The pairs. Each good side stays as it is.
for n in 1:ts 2:tsx 3:js 4:ts 5:tsx 6:js; do
  printf 'import { withNuqsTestingAdapter } from "nuqs/adapters/testing";\nexport const wrapper = withNuqsTestingAdapter();\n' \
    >"rulebook/pairs/react.testing.1/${n%:*}/bad-2.${n#*:}"
  d="rulebook/pairs/react.testing.1/${n%:*}"
  printf 'import * as router from "react-router";\nexport const Router = router.MemoryRouter;\n' >"$d/bad-3.${n#*:}"
  printf 'export { MemoryRouter } from "react-router";\n' >"$d/bad-4.${n#*:}"
  printf 'export * from "react-router";\n' >"$d/bad-5.${n#*:}"
done

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
grep -qF 'withNuqsTestingAdapter' rulebook/framework/react/rules/testing.jsonl || { echo 'The names are not there: run add first.' >&2; exit 1; }
gragas decision new --slug decide-harness-testing-adapter --title 'The harness rule reads the URL state testing adapter' \
  --text 'react.testing.1 refuses the nuqs testing adapter in specs and stories as it refuses a memory router: the harness builds both. The hosted run has proved the pairs.' \
  --rejected 'A rule of its own for the adapter: it stands in for the same address as the memory router.' --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
