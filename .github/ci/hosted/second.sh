# Adds one rule to ts.lint and takes it from proposed to trial: text is never run as code (6 ESLint entries, each
# with its pair), and the decision rows.
# Run with bash from the root of the repository. It stops at the first thing that isn't as expected.
set -euo pipefail

last=$(grep -E '^ts\.lint\.[0-9]+$' rulebook/ids.lock | sed 's/.*\.//' | sort -n | tail -1)
test -n "$last" || { echo 'no id of ts.lint in ids.lock' >&2; exit 1; }
ID="ts.lint.$((last + 1))"
export ID
STATEMENT='Never run text as code: no `eval`, no function made from a string, no string handed to a timer, no `document.write`, no script element made at run time.'
export STATEMENT
gragas rule new --concern ts.lint --statement "$STATEMENT" --strength must --source eslint-docs --apply
test "$(grep -cF -- "\"id\":\"$ID\"" rulebook/lang/ts/rules/lint.jsonl)" = 1 || { echo "no line of $ID" >&2; exit 1; }

mkdir -p "rulebook/pairs/$ID/1"
cat > "rulebook/pairs/$ID/1/bad.js" <<'PAIR'
export const run = (text) => eval(text);
PAIR
mkdir -p "rulebook/pairs/$ID/1"
cat > "rulebook/pairs/$ID/1/good.js" <<'PAIR'
export const run = (text) => JSON.parse(text);
PAIR
mkdir -p "rulebook/pairs/$ID/2"
cat > "rulebook/pairs/$ID/2/bad.ts" <<'PAIR'
export const build = (body: string) => new Function(body);
PAIR
mkdir -p "rulebook/pairs/$ID/2"
cat > "rulebook/pairs/$ID/2/good.ts" <<'PAIR'
export const build = (body: string) => () => body;
PAIR
mkdir -p "rulebook/pairs/$ID/3"
cat > "rulebook/pairs/$ID/3/bad.ts" <<'PAIR'
/* global setTimeout */
setTimeout("go()", 1);
PAIR
mkdir -p "rulebook/pairs/$ID/3"
cat > "rulebook/pairs/$ID/3/good.ts" <<'PAIR'
/* global setTimeout */
setTimeout(() => {}, 1);
PAIR
mkdir -p "rulebook/pairs/$ID/4"
cat > "rulebook/pairs/$ID/4/bad.ts" <<'PAIR'
setInterval(`go()`, 1);
PAIR
mkdir -p "rulebook/pairs/$ID/4"
cat > "rulebook/pairs/$ID/4/good.ts" <<'PAIR'
setInterval(() => {}, 1);
PAIR
mkdir -p "rulebook/pairs/$ID/5"
cat > "rulebook/pairs/$ID/5/bad.ts" <<'PAIR'
document.write("<p></p>");
PAIR
mkdir -p "rulebook/pairs/$ID/5"
cat > "rulebook/pairs/$ID/5/good.ts" <<'PAIR'
document.body.append(document.createElement("p"));
PAIR
mkdir -p "rulebook/pairs/$ID/6"
cat > "rulebook/pairs/$ID/6/bad.ts" <<'PAIR'
document.head.append(document.createElement("script"));
PAIR
mkdir -p "rulebook/pairs/$ID/6"
cat > "rulebook/pairs/$ID/6/good.ts" <<'PAIR'
document.head.append(document.createElement("style"));
PAIR
sha256sum -c - <<SUMS
bed94eba25ebedffcc68603276cbd848bede72ff46b132ad21128dfaabdfbe4d  rulebook/pairs/$ID/1/bad.js
73b767c6b1a0586175e8e375dfe26a7549d3937b08e3c61fb44abd3fe15bcf0e  rulebook/pairs/$ID/1/good.js
1f154f7acede0f48cf02cb4de5647564711c526bc037f321385292ed9e8078ff  rulebook/pairs/$ID/2/bad.ts
7c3976a30339a5752bcbfbc950a66cbfaa342f703970c800167d2c0485bb7f52  rulebook/pairs/$ID/2/good.ts
422514ed5b214fc13ff2bb540f6b151c7c1d748856f834c39c1933fb2ec4cdcc  rulebook/pairs/$ID/3/bad.ts
6ca4d347873ebaf45a351abfbab9a9ffeadd887b46213e1b3c8503137ff94cfd  rulebook/pairs/$ID/3/good.ts
3faeb1e63b4f9d210092698aab8ca6b8bdbd1b129d2f75074986406ccee6c340  rulebook/pairs/$ID/4/bad.ts
9464252a3ad942345a0c6bfabbbdb3f197dbfb91a2c10cac32ea7798e480f3ab  rulebook/pairs/$ID/4/good.ts
d6a53ccdbc4f702df5d4f851325ff4ac45f72fe7279a1f3d5bcba07d26eb72e2  rulebook/pairs/$ID/5/bad.ts
f56fcb19605cde24ec80c8dc1a949d478eec60b42314cceebfc4fd608dff29b1  rulebook/pairs/$ID/5/good.ts
7a51f292dc023c4377cd3413bc8ad9eb72e499094cf4072c0dcc54241715101c  rulebook/pairs/$ID/6/bad.ts
c2e30cba2c0be5cd8e30c3fcae5c44f469a181621094024b62c02011c8aba899  rulebook/pairs/$ID/6/good.ts
SUMS

# ---- the fields of the line that the command does not write
SPEC='{"statement":"Never run text as code: no `eval`, no function made from a string, no string handed to a timer, no `document.write`, no script element made at run time.","files":["**/*.ts","**/*.tsx","**/*.mts","**/*.cts","**/*.js","**/*.jsx","**/*.mjs","**/*.cjs"],"tags":["lang","ts","ts.lint","subject.security","subject.checks"],"reasoning":{"definition":"Text is not handed to anything that runs it: not to eval or the Function constructor, not to a timer in place of a function, not to document.write, and no script element is built while the program runs. It holds in a browser and in a server alike.","pros":["Text that is run as code lets whoever can shape the text run code of their own, and neither the type check nor a reader of the code sees what will run."],"cons":["A loader that must add a script element, such as for a third party'\''s widget, needs a waiver with its reason."]},"sources":[{"ref":"eslint-docs","backs":"statement"}],"bindings":[{"tool":"eslint","target":"source","entry":"no-eval","severity":"error","rung":1,"run_point":"commit","pair":1,"pair_path":"src/index.js","misses":"Reads eval by that name, and as a member of a global the config declares. A copy of eval under another name is not followed."},{"tool":"eslint","target":"source","entry":"no-new-func","severity":"error","rung":1,"run_point":"commit","pair":2,"pair_path":"src/index.ts","misses":"Reads Function called by that name. A function made through a constructor property is not seen."},{"tool":"eslint","target":"source","entry":"no-implied-eval","severity":"error","rung":1,"run_point":"commit","pair":3,"pair_path":"src/index.ts","misses":"Reads a timer only where the project'\''s config declares it as a global; with none declared it reports nothing, and the timer-text entry beside it is what holds."},{"tool":"eslint","target":"source","entry":"no-restricted-syntax:timer-text","severity":"error","rung":1,"run_point":"commit","pair":4,"pair_path":"src/index.ts","misses":"Reads a string or template written as the first argument of setTimeout or setInterval. A string held in a variable or joined with + is not seen.","options":{"message":"never run text as code","selector":"CallExpression[callee.name=/^set(Timeout|Interval)$/][arguments.0.value=type(string)], CallExpression[callee.name=/^set(Timeout|Interval)$/] > TemplateLiteral.arguments:first-child, CallExpression[callee.object.name=/^(window|globalThis|self)$/][callee.property.name=/^set(Timeout|Interval)$/][arguments.0.value=type(string)], CallExpression[callee.object.name=/^(window|globalThis|self)$/][callee.property.name=/^set(Timeout|Interval)$/] > TemplateLiteral.arguments:first-child"}},{"tool":"eslint","target":"source","entry":"no-restricted-syntax:document-write","severity":"error","rung":1,"run_point":"commit","pair":5,"pair_path":"src/index.ts","misses":"Reads write and writeln called on document. Another name for the document is not followed.","options":{"message":"never run text as code","selector":"CallExpression[callee.object.name='\''document'\''][callee.property.name=/^write(ln)?$/], CallExpression[callee.object.property.name='\''document'\''][callee.property.name=/^write(ln)?$/]"}},{"tool":"eslint","target":"source","entry":"no-restricted-syntax:script-element","severity":"error","rung":1,"run_point":"commit","pair":6,"pair_path":"src/index.ts","misses":"Reads createElement on document with the tag written as a string. A tag held in a variable, and a script element that markup or a library makes, are not seen.","options":{"message":"never run text as code","selector":"CallExpression[callee.object.name='\''document'\''][callee.property.name='\''createElement'\''][arguments.0.value=/^script$/i]"}}],"pairs":[{"number":1,"target":"source"},{"number":2,"target":"source"},{"number":3,"target":"source"},{"number":4,"target":"source"},{"number":5,"target":"source"},{"number":6,"target":"source"}]}' node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const s = JSON.parse(process.env.SPEC);
const file = 'rulebook/lang/ts/rules/lint.jsonl';
const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
const at = rows.findIndex((l) => JSON.parse(l).id === process.env.ID);
const rule = JSON.parse(rows[at]);
assert.equal(rule.statement, process.env.STATEMENT);
assert.equal((rule.bindings ?? []).length, 0);
assert.equal((rule.pairs ?? []).length, 0);
Object.assign(rule, { files: s.files, tags: s.tags, reasoning: s.reasoning, sources: s.sources, pairs: s.pairs, bindings: s.bindings });
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
rows[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
fs.writeFileSync(file, rows.map((l) => l + '\n').join(''));
JS

decision() { # slug, title, text
  SLUG="$1" TITLE="$2" TEXT="$3" node -e '
const e = process.env;
process.stdout.write(JSON.stringify({ cited_bindings: [], cited_rules: [e.ID], cited_sources: ["eslint-docs"], decided_on: "2027-01-02",
  decision_id: e.SLUG, position: null, rejected: [], text: e.TEXT, title: e.TITLE, who: "hand edit" }) + "\n");' >> rulebook/decisions.jsonl
}
decision "decide-new-${ID//./-}" "$ID enters the book as proposed" 'No rule says that text is never run as code. The one about the built page'\''s security policy covers a page alone, and the same text run as code is as wrong in a server. So the rule stands with the language, on JavaScript and TypeScript alike.'
decision "decide-trial-${ID//./-}" "$ID enters trial" 'ESLint holds it with three core rules and three named bans of syntax, each with an example pair. On trial the check counts; a release holds it on trial before it can be active.'
gragas validate --apply
gragas rule promote "$ID" --decision "decide-trial-${ID//./-}" --apply
gragas validate
echo "rule: $ID"
git status --short
git diff --stat
