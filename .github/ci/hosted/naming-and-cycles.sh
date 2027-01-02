# code.naming.2 and arch.layers.4. "add" writes the two pairs of code.naming.2, gives both rules their public sources,
# and changes code.naming.2's file-name entry: a name begins with a letter, a middle extension is ignored, and
# __root.ts(x) straight under routes/ is let through (the last two loosen it). It also has the pairs' runner
# lint further bad names. "promote" writes the decision and moves arch.layers.4 to trial, and runs only after the
# hosted run has proved every pair. It stops at the first thing that isn't as expected.
# Run with bash from the root of the repository.
set -euo pipefail

add() {
if [ -e rulebook/pairs/code.naming.2 ]; then echo 'code.naming.2 has pairs already.' >&2; exit 1; fi

gragas source new --slug check-file-filename-naming --source-kind vendor-document \
	--title "eslint-plugin-check-file: filename-naming-convention" \
	--locator "url:https://github.com/dukeluo/eslint-plugin-check-file/blob/main/docs/rules/filename-naming-convention.md" --apply
gragas source new --slug tanstack-router-file-naming --source-kind vendor-document \
	--title "TanStack Router: file naming conventions" \
	--locator "url:https://github.com/TanStack/router/blob/main/docs/router/routing/file-naming-conventions.md" --apply
gragas source new --slug dependency-cruiser-circular --source-kind vendor-document \
	--title "dependency-cruiser: rules reference, circular" \
	--locator "url:https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md#circular" --apply

node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const out = new Map();
// The one line of one rule, in whichever rule file holds it, read and written back in the form it had.
const edit = (id, change) => {
  const hits = fs.globSync('rulebook/**/rules/*.jsonl').filter((f) =>
    fs.readFileSync(f, 'utf8').split('\n').some((l) => l && JSON.parse(l).id === id));
  assert.equal(hits.length, 1, id + ' is in ' + hits.length + ' files');
  const rows = fs.readFileSync(hits[0], 'utf8').split('\n').filter(Boolean);
  const at = rows.findIndex((l) => JSON.parse(l).id === id);
  const rule = JSON.parse(rows[at]);
  assert.equal(JSON.stringify(rule), rows[at], 'the line of ' + id + ' is in another form');
  change(rule);
  rows[at] = JSON.stringify(rule);
  out.set(hits[0], rows.map((l) => l + '\n').join(''));
};

edit('code.naming.2', (rule) => {
  assert.equal(rule.status, 'active');
  assert.equal(rule.pairs, undefined);
  assert.deepEqual(rule.bindings.map((b) => b.entry),
    ['check-file/filename-naming-convention', 'check-file/folder-naming-convention']);
  const [file, folder] = rule.bindings;
  const glob = '**/*.{ts,tsx,mts,cts}';
  assert.equal(file.options[glob], '+([a-z0-9])*([-.]+([a-z0-9]))');
  const name = '+([a-z])*([a-z0-9])*(-+([a-z0-9]))*(.*)';
  // The exclusion in the first key has no end anchor, so it also drops every path that only begins routes/__root.ts.
  // The second and third keys take those back, and neither fits __root.ts or __root.tsx.
  file.options = { '!(**/routes/__root|routes/__root).{ts,tsx}': name, '**/__root.*.{ts,tsx}': name,
    '**/__root.*/**/*.{ts,tsx}': name, '**/*.{mts,cts}': name };
  const was = 'For TypeScript files the style is kebab-case with middle extensions ignored.';
  assert.equal(rule.reasoning.definition.split(was).length, 2, 'the definition is not as expected');
  rule.reasoning.definition = rule.reasoning.definition.replace(was,
    was + ' One name is let through: __root.ts or __root.tsx straight under a routes folder, which TanStack Router asks for.');
  rule.sources.push({ ref: 'check-file-filename-naming', backs: 'statement' });
  rule.sources.push({ ref: 'tanstack-router-file-naming', backs: 'statement' });
  rule.pairs = [{ number: 1, target: 'source' }, { number: 2, target: 'source' }];
  Object.assign(file, { pair: 1, pair_path: 'src/__root.tsx' });
  Object.assign(folder, { pair: 2, pair_path: 'src/UserProfile/index.ts' });
});

edit('arch.layers.4', (rule) => {
  assert.equal(rule.status, 'proposed');
  assert.equal(rule.sources, undefined);
  rule.sources = [{ ref: 'dependency-cruiser-circular', backs: 'statement' }];
  assert.equal(rule.bindings.length, 1);
  assert.equal(rule.bindings[0].misses, 'Finds cycles among TypeScript and JavaScript modules; other languages, and the known-cycle list that only shrinks, are not checked.');
  rule.bindings[0].misses = 'Finds cycles among TypeScript and JavaScript modules; a cycle that a type-only import closes, other languages, and the known-cycle list that only shrinks, are not checked.';
});

// The two cases by name in the pairs' own runner go. In their place stand further bad names of the file entry,
// linted beside its pair: a pair has one pair_path, so it shows one bad name.
{
  const runner = '.github/ci/pairs-tools/eslint.mjs';
  let text = fs.readFileSync(runner, 'utf8');
  const once = (from, to) => {
    assert.equal(text.split(from).length, 2, 'not there exactly once: ' + from);
    text = text.replace(from, () => to);
  };
  const lines = (...all) => all.join('\n');
  const row = (entry, bad, good) => lines(
    '  {', '    rule: "code.naming.2",', `    entry: "check-file/${entry}",`, `    bad: "${bad}",`,
    ...(good === undefined ? [] : [`    good: "${good}",`]), '    content: "export const size = 1;\\n",', '  },', '');
  once('const CASES = [\n'
    + row('filename-naming-convention', 'src/PriceList.ts', 'src/price-list.ts')
    + row('folder-naming-convention', 'src/domains/PriceList/index.ts', 'src/domains/price-list/index.ts')
    + '];\n', 'const CASES = [\n'
    + row('filename-naming-convention', 'src/routes/__Root.tsx')
    + row('filename-naming-convention', 'src/routes/__root.ts.tsx')
    + row('filename-naming-convention', 'src/routes/__root.ts/UserProfile.ts')
    + row('filename-naming-convention', 'src/UserProfile.test.ts')
    + '];\n');
  once(lines(
    "// Cases by name: a rule about a file's or a folder's NAME, which a pair cannot show because both sides of a pair",
    '// sit at one pair_path. One content at two paths: red on the bad one, clean on the good one. Such a case counts as',
    "// that binding's pair. A row whose binding is gone, or whose binding has a pair, is red.",
  ), lines(
    "// Further bad names, for a rule about a file's name: a pair has one pair_path, so it shows one bad name. Each row",
    "// is linted beside the binding's pair and must be red too. A row whose binding is gone, or has no pair, is red.",
  ));
  once(lines(
    'const caseOf = (b) => CASES.find((c) => c.rule === b.rule_id && c.entry === b.entry);',
    '',
    '// sides is what a binding is proved on: its example pair, or its case by name.',
    'const sides = (binding) => {',
    '  const named = caseOf(binding);',
    '  if (binding.pair === undefined) {',
    '    if (named === undefined) throw new Error("the binding has no pair");',
    '    return { bad: { at: named.bad, content: named.content }, good: { at: named.good, content: named.content } };',
    '  }',
    '  if (named !== undefined) throw new Error("the binding has a pair, so its case by name must go");',
  ), lines(
    'const casesOf = (b) => CASES.filter((c) => c.rule === b.rule_id && c.entry === b.entry);',
    '',
    "// sides is what a binding is proved on: its example pair, and any further bad name.",
    'const sides = (binding) => {',
    '  if (binding.pair === undefined) throw new Error("the binding has no pair");',
  ));
  once(lines(
    '  return Object.fromEntries(',
    '    ["bad", "good", ...further.sort()].map((side) => {',
  ), lines(
    '  const names = casesOf(binding).map((c, i) => [`name-${i + 1}`, { at: c.bad, content: c.content }]);',
    '  const held = Object.fromEntries(',
    '    ["bad", "good", ...further.sort()].map((side) => {',
  ));
  once(lines(
    '      return [side, { at: binding.pair_path, content: fs.readFileSync(path.join(from, file), "utf8") }];',
    '    }),',
    '  );',
    '};',
  ), lines(
    '      return [side, { at: binding.pair_path, content: fs.readFileSync(path.join(from, file), "utf8") }];',
    '    }),',
    '  );',
    '  return { ...held, ...Object.fromEntries(names) };',
    '};',
  ));
  once('if (caseOf(binding) !== undefined) throw', 'if (casesOf(binding).length > 0) throw');
  once('if (bindings.some((b) => caseOf(b) === c)) continue;', 'if (bindings.some((b) => casesOf(b).includes(c))) continue;');
  once('binding.pair ?? (caseOf(binding) ? "(case by name)" : "(none)")', 'binding.pair ?? "(none)"');
  out.set(runner, text);
}

const body = 'export const userProfile = "user profile";\n';
for (const side of ['1/bad/src/__root.tsx', '1/good/src/routes/__root.tsx', '1/good/src/routes/stores.$storeId.tsx',
  '1/good/src/user-profile.ts', '2/bad/src/UserProfile/index.ts', '2/good/src/user-profile/index.ts']) {
  out.set('rulebook/pairs/code.naming.2/' + side, body);
}
for (const [file, text] of out) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
JS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
if grep -qF '"decision_id":"decide-trial-import-cycles"' rulebook/decisions.jsonl; then echo 'The decision is already written.' >&2; exit 1; fi
gragas decision new --slug decide-trial-import-cycles \
	--title "Import cycles go on trial" \
	--text "The dependency-cruiser entry no-circular has an example pair that fails on a cycle and passes without one, and the rule has a public source. The entry finds cycles among TypeScript and JavaScript modules; a cycle that a type-only import closes, other languages, and the known-cycle list that only shrinks, are not checked." \
	--rejected "Leave the rule proposed: a proposed rule is placed in no project, so no cycle is found." \
	--rejected "Make the rule active now: what it would newly refuse in a project is not counted yet." \
	--apply
gragas rule promote arch.layers.4 --decision decide-trial-import-cycles --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
