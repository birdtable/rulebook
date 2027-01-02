# web.structure.1 read for the Wails runtime and the generated bindings. The rule is active; no status
# moves. Run with bash from the root of the repository. "add" writes the source, three entries and their pair.
# "promote" writes the decision and runs only after the hosted run has proved the pair. It stops at the first thing
# that isn't as expected.
set -euo pipefail

add() {
if grep -qF '"entry":"web-structure-1-wails"' rulebook/program/web/rules/structure.jsonl; then echo 'The entries are there already.' >&2; exit 1; fi
[ ! -e rulebook/pairs/web.structure.1/2 ] || { echo 'web.structure.1 has a pair 2 already.' >&2; exit 1; }

gragas source new --slug wails-bindings-methods --source-kind vendor-document --title 'Wails v3: Method bindings' \
  --locator 'url:https://github.com/wailsapp/wails/blob/master/docs/mpress/content/features/bindings/methods.md' --apply

node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const edit = (book, id, change) => {
  const lines = fs.readFileSync(book, 'utf8').split('\n').filter(Boolean);
  const at = lines.findIndex((l) => JSON.parse(l).id === id);
  assert.ok(at >= 0, id);
  const rule = JSON.parse(lines[at]);
  assert.equal(JSON.stringify(rule), lines[at], id + ': the line has another form');
  assert.equal(rule.status, 'active');
  change(rule);
  assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
  lines[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
  fs.writeFileSync(book, lines.map((l) => l + '\n').join(''));
};
const once = (text, from, to) => {
  assert.equal(text.split(from).length, 2, 'not there exactly once: ' + from);
  return text.split(from).join(to);
};

edit('rulebook/program/web/rules/structure.jsonl', 'web.structure.1', (rule) => {
  const from = '^["\'](@wailsio/runtime(/.*)?|(.*/)?@?bindings/.+)["\']$';
  const value = { any: [
    { kind: 'import_statement', has: { field: 'source', regex: from } },
    { kind: 'export_statement', has: { field: 'source', regex: from } },
    { kind: 'call_expression', all: [
      { has: { field: 'function', regex: '^import$' } },
      { has: { field: 'arguments', has: { kind: 'string', regex: from } } },
    ] },
  ] };
  assert.deepEqual(rule.pairs.map((p) => p.number), [1]);
  const added = ['', '-tsx', '-js'].map((end) => {
    const old = rule.bindings.find((x) => x.entry === 'web-structure-1-network' + end);
    assert.ok(old, end);
    const b = structuredClone(old);
    b.entry = 'web-structure-1-wails' + end;
    b.value = structuredClone(value);
    b.options.message = 'web.structure.1: the desktop runtime and its bindings are imported by the one client module (rulebook program/web, structure)';
    b.pair = 2;
    // The generated files import the runtime themselves.
    b.options.ignores.push('**/bindings/**');
    b.misses = 'Refuses an import of the Wails runtime, and of a path below a folder or alias named bindings, outside the client module, the tests and the generated folder itself. An import through an alias of another name is not seen, and neither is a require in either form, a dynamic import of a template literal or a built-up path, an import of the bindings folder itself with no path below it, a module named only to a test double such as vi.mock, or the runtime loaded from the path it is served at. Any other folder named bindings is refused too, such as a project\'s own ./bindings/keys. A type-only import is refused like any other. Code inside any folder named bindings is not read, a project\'s own folder of that name included.';
    return b;
  });
  rule.bindings.push(...added);
  rule.pairs.push({ number: 2, target: 'source' });
  rule.reasoning.definition += ' The bridge of a desktop shell is its transport too: the client module alone imports the Wails runtime and the generated bindings.';
  rule.sources.push({ ref: 'wails-bindings-methods', where: 'the generated functions under bindings/<import path>/ are how the frontend calls Go', backs: 'statement' });
});
JS

# The pair
mkdir -p rulebook/pairs/web.structure.1/2
printf 'import { Events } from "@wailsio/runtime";\nexport const on = Events.On;\n' >rulebook/pairs/web.structure.1/2/bad.ts
printf 'import { Greet } from "../bindings/example.com/app/greetservice";\nexport const greet = Greet;\n' >rulebook/pairs/web.structure.1/2/bad-2.ts
printf 'import { GreetService } from "../bindings/changeme";\nexport const greet = GreetService;\n' >rulebook/pairs/web.structure.1/2/bad-3.ts
printf 'import { greet } from "./client.js";\nexport const hello = greet;\n' >rulebook/pairs/web.structure.1/2/good.ts

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
grep -qF '"entry":"web-structure-1-wails"' rulebook/program/web/rules/structure.jsonl || { echo 'The entries are not there: run add first.' >&2; exit 1; }
gragas decision new --slug decide-desktop-bridge --title 'The client module rule reads the desktop bridge' \
  --text 'web.structure.1 refuses an import of the Wails runtime or bindings outside the client module. The hosted run has proved the pair.' \
  --rejected 'A rule of its own for the bridge: it is the same one module that reaches outside the page.' --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
