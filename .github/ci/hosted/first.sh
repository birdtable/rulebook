# Adds two rules and takes each from proposed to trial: JavaScript's own errors (ts.lint, 18 entries) and
# the story tool's addons (web.testing, 1 entry), with their pairs, path scopes, a source and the decision rows. Also
# one line of words on react.components.3.
# Run with bash from the root of the repository. It stops at the first thing that isn't as expected.
set -euo pipefail

once() { # file text: the text stands on exactly one line
  test "$(grep -cF -- "$2" "$1")" = 1 || { echo "not exactly once in $1: $2" >&2; exit 1; }
}
next_id() { # concern: the number after the highest one in ids.lock
  local last
  last=$(grep -E "^${1//./\\.}\.[0-9]+$" rulebook/ids.lock | sed 's/.*\.//' | sort -n | tail -1)
  test -n "$last" || { echo "no id of $1 in ids.lock" >&2; exit 1; }
  echo "$1.$((last + 1))"
}

# 0. The source of the second rule, which the command needs to be there
if grep -qF '"source_id":"eslint-plugin-storybook"' rulebook/sources.jsonl; then echo 'the source is there already' >&2; exit 1; fi
cat >> rulebook/sources.jsonl <<'ROW'
{"kind":"vendor-document","locator":"url:https://github.com/storybookjs/storybook/tree/next/code/lib/eslint-plugin","source_id":"eslint-plugin-storybook","title":"eslint-plugin-storybook documentation"}
ROW

# ---- ts.lint
JS_ID=$(next_id ts.lint)
export JS_ID
STATEMENT='Report as errors in JavaScript files, which no compiler checks, the linter'\''s core rules against code that fails or misleads at run time.'
gragas rule new --concern ts.lint --statement "$STATEMENT" --strength must --source eslint-docs --apply
once rulebook/lang/ts/rules/lint.jsonl "\"id\":\"$JS_ID\""
mkdir -p "rulebook/pairs/$JS_ID/1/bad/src"
cat > "rulebook/pairs/$JS_ID/1/bad/src/item.cjs" <<'PAIR'
class Item extends Array { constructor() {} }
module.exports = Item;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/1/good/src"
cat > "rulebook/pairs/$JS_ID/1/good/src/item.cjs" <<'PAIR'
class Item extends Array { constructor() { super(); } }
module.exports = Item;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/1/good/src"
cat > "rulebook/pairs/$JS_ID/1/good/src/twin.ts" <<'PAIR'
class Item extends Array { constructor() {} }
module.exports = Item;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/2"
cat > "rulebook/pairs/$JS_ID/2/bad.cjs" <<'PAIR'
module.exports = { get size() {} };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/2"
cat > "rulebook/pairs/$JS_ID/2/good.cjs" <<'PAIR'
module.exports = { get size() { return 0; } };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/3"
cat > "rulebook/pairs/$JS_ID/3/bad.cjs" <<'PAIR'
class Item {}
Item = null;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/3"
cat > "rulebook/pairs/$JS_ID/3/good.cjs" <<'PAIR'
class Item {}
module.exports = Item;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/4"
cat > "rulebook/pairs/$JS_ID/4/bad.cjs" <<'PAIR'
const total = 0;
total = 1;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/4"
cat > "rulebook/pairs/$JS_ID/4/good.cjs" <<'PAIR'
let total = 0;
total = 1;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/5"
cat > "rulebook/pairs/$JS_ID/5/bad.cjs" <<'PAIR'
function add(a, a) { return a; }
module.exports = add;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/5"
cat > "rulebook/pairs/$JS_ID/5/good.cjs" <<'PAIR'
function add(a, b) { return a + b; }
module.exports = add;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/6"
cat > "rulebook/pairs/$JS_ID/6/bad.cjs" <<'PAIR'
class Item { size() {} size() {} }
module.exports = Item;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/6"
cat > "rulebook/pairs/$JS_ID/6/good.cjs" <<'PAIR'
class Item { size() {} name() {} }
module.exports = Item;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/7"
cat > "rulebook/pairs/$JS_ID/7/bad.cjs" <<'PAIR'
module.exports = { size: 1, size: 2 };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/7"
cat > "rulebook/pairs/$JS_ID/7/good.cjs" <<'PAIR'
module.exports = { size: 1, count: 2 };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/8"
cat > "rulebook/pairs/$JS_ID/8/bad.cjs" <<'PAIR'
function run() {}
run = null;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/8"
cat > "rulebook/pairs/$JS_ID/8/good.cjs" <<'PAIR'
function run() {}
module.exports = run;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/9"
cat > "rulebook/pairs/$JS_ID/9/bad.mjs" <<'PAIR'
import total from "./total.mjs";
total = 1;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/9"
cat > "rulebook/pairs/$JS_ID/9/good.mjs" <<'PAIR'
import total from "./total.mjs";
export const next = total + 1;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/10"
cat > "rulebook/pairs/$JS_ID/10/bad.cjs" <<'PAIR'
module.exports = new Symbol("id");
PAIR
mkdir -p "rulebook/pairs/$JS_ID/10"
cat > "rulebook/pairs/$JS_ID/10/good.cjs" <<'PAIR'
module.exports = Symbol("id");
PAIR
mkdir -p "rulebook/pairs/$JS_ID/11"
cat > "rulebook/pairs/$JS_ID/11/bad.cjs" <<'PAIR'
module.exports = Math();
PAIR
mkdir -p "rulebook/pairs/$JS_ID/11"
cat > "rulebook/pairs/$JS_ID/11/good.cjs" <<'PAIR'
module.exports = Math.random();
PAIR
mkdir -p "rulebook/pairs/$JS_ID/12"
cat > "rulebook/pairs/$JS_ID/12/bad.cjs" <<'PAIR'
var total = 0;
var total = 1;
module.exports = total;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/12"
cat > "rulebook/pairs/$JS_ID/12/good.cjs" <<'PAIR'
var total = 0;
total = 1;
module.exports = total;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/13"
cat > "rulebook/pairs/$JS_ID/13/bad.cjs" <<'PAIR'
module.exports = { set size(v) { return v; } };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/13"
cat > "rulebook/pairs/$JS_ID/13/good.cjs" <<'PAIR'
module.exports = { set size(v) { this.held = v; } };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/14"
cat > "rulebook/pairs/$JS_ID/14/bad.cjs" <<'PAIR'
class Item extends Array { constructor() { this.a = 1; super(); } }
module.exports = Item;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/14"
cat > "rulebook/pairs/$JS_ID/14/good.cjs" <<'PAIR'
class Item extends Array { constructor() { super(); this.a = 1; } }
module.exports = Item;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/15"
cat > "rulebook/pairs/$JS_ID/15/bad.cjs" <<'PAIR'
module.exports = missing;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/15"
cat > "rulebook/pairs/$JS_ID/15/good.cjs" <<'PAIR'
const found = 1;
module.exports = found;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/16"
cat > "rulebook/pairs/$JS_ID/16/bad.cjs" <<'PAIR'
module.exports = function size() { return 1; size(); };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/16"
cat > "rulebook/pairs/$JS_ID/16/good.cjs" <<'PAIR'
module.exports = function size() { return 1; };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/17"
cat > "rulebook/pairs/$JS_ID/17/bad.cjs" <<'PAIR'
module.exports = (key, map) => !key in map;
PAIR
mkdir -p "rulebook/pairs/$JS_ID/17"
cat > "rulebook/pairs/$JS_ID/17/good.cjs" <<'PAIR'
module.exports = (key, map) => !(key in map);
PAIR
mkdir -p "rulebook/pairs/$JS_ID/18"
cat > "rulebook/pairs/$JS_ID/18/bad.cjs" <<'PAIR'
module.exports = (o) => { with (o) { return size; } };
PAIR
mkdir -p "rulebook/pairs/$JS_ID/18"
cat > "rulebook/pairs/$JS_ID/18/good.cjs" <<'PAIR'
module.exports = (o) => o.size;
PAIR
sha256sum -c - <<SUMS
5c322a571d61e48c5796dd1e54da834109824ecd0e38e7b6c69379c10264a79b  rulebook/pairs/$JS_ID/1/bad/src/item.cjs
5be685548120080313635ea1220f3ce784909b98bf4dfd6fa6403d2efd8053c4  rulebook/pairs/$JS_ID/1/good/src/item.cjs
5c322a571d61e48c5796dd1e54da834109824ecd0e38e7b6c69379c10264a79b  rulebook/pairs/$JS_ID/1/good/src/twin.ts
38056ea818da5c51314a875479664f57c18a31361bc0f28370bcb60f8235ef56  rulebook/pairs/$JS_ID/2/bad.cjs
6b4f8d7ea46a64a4f5891e81985b9d7f128922096e6dfbe13057f863337a19f8  rulebook/pairs/$JS_ID/2/good.cjs
050b89ed2d1dc56edce0f893661f2187e7edc1664f9a412106e1472426bf94a6  rulebook/pairs/$JS_ID/3/bad.cjs
aca57e040d7bc3d45f87d1531c80bff065164dfc0c34c438569d43c8bad87548  rulebook/pairs/$JS_ID/3/good.cjs
5278b4629f110a66052d97de03755d38f611d7396eb098dec6e430341783dd87  rulebook/pairs/$JS_ID/4/bad.cjs
cf2659647064dd6f2f7f3b257022732a633117ba9f1b9bda8905bf93b40c7aa5  rulebook/pairs/$JS_ID/4/good.cjs
48f1bfd6f658c600aa74be140defb8eccf0625dd85ae26d59f80a5d1c18e55b8  rulebook/pairs/$JS_ID/5/bad.cjs
bee2ecfa7cea19b065feb4d13a7ca7d3758e8c3b37e3d3b2486a6c2de537e17f  rulebook/pairs/$JS_ID/5/good.cjs
af4d84bfda2a5b3d671e84fd9cd59ac305f8f1596400eb723e09f3044c11da2d  rulebook/pairs/$JS_ID/6/bad.cjs
7005831ddf5a6ed1d74073d3831a2eac9ba718dbb53d1b462afa47633e560407  rulebook/pairs/$JS_ID/6/good.cjs
54740b3ead50e2f48237598305e92c45ae66ba7a7b89eb71a7acbbdea486abea  rulebook/pairs/$JS_ID/7/bad.cjs
ecb73e496a66ec8bf2dcd1541f234cc5b1719b2bf31337ff2c2aea9be63a89af  rulebook/pairs/$JS_ID/7/good.cjs
d8b9b6eff17fb1a5eb008fad36c9d634c3de720f83c92cfceaaac8eef502be00  rulebook/pairs/$JS_ID/8/bad.cjs
3d68d5deb737bba9ed1900f899852f68c5c95a70289be3038f08b3af023588d5  rulebook/pairs/$JS_ID/8/good.cjs
580a8bb2bbc3b57e8bd18daef0a65e4739f8a6741fad59c17ce29465a23614cd  rulebook/pairs/$JS_ID/9/bad.mjs
10e63549fd390c77f53e3f558fb3d88c6e11d2c093cd5a7d9f33667f1f1f27fb  rulebook/pairs/$JS_ID/9/good.mjs
7134b48df3ce5eaf43b9e07b6e033151d0f6d37ec95904277c92faa6d907ff4c  rulebook/pairs/$JS_ID/10/bad.cjs
cef1234aa760fc409ada5097308bf4ea35c27422b5c3892fe37adc115695acdd  rulebook/pairs/$JS_ID/10/good.cjs
841b49f032de7dd8d57853bfd1be362f5e4810694ad6e94ab6bea3985c79de33  rulebook/pairs/$JS_ID/11/bad.cjs
1a040c0df6578910416eb43191a2e1c00ddc2cc5390f766986035912c5ecc11e  rulebook/pairs/$JS_ID/11/good.cjs
43d248d47e129084177cdaa5ba53cf56a4aefa6f7dc12ba52bc7c50cd6223516  rulebook/pairs/$JS_ID/12/bad.cjs
05ccca652c8c72cf7475cbff1fbaddf81c1fb40bcaf839e284b8b65e34f7581e  rulebook/pairs/$JS_ID/12/good.cjs
69a66478938e7083093231cd00fb031e21f52adf5de33f98e1b926427c11f33e  rulebook/pairs/$JS_ID/13/bad.cjs
f84c17898a0122c021107a6f3ab753ed1b6289bce8666fbfb33ead95be5c16e8  rulebook/pairs/$JS_ID/13/good.cjs
d222f4ad91563caec5d65144909de2b90e3ded60d1e47e8d616449f85e3fddd0  rulebook/pairs/$JS_ID/14/bad.cjs
1007ab325611db847cd2bc5aa78a7f970552cbdf78beb94d5d3c13679eecad92  rulebook/pairs/$JS_ID/14/good.cjs
696ded57f65e72d68f64e6efaf067a1ab0e3fc9b9f24d2c6141093427519172f  rulebook/pairs/$JS_ID/15/bad.cjs
dd79aaa2c466fb4837cd4ae3d2ed7c5c937d35bfe0f825029818940016da233c  rulebook/pairs/$JS_ID/15/good.cjs
8ec3d400cd00cc2965cefddb4d1dfd663713f7bf0e5e840a0c2bd96628f9d216  rulebook/pairs/$JS_ID/16/bad.cjs
0994fe6a9611de1d2b9955c4e3c535587cab6c84286d976b55a79baefb21f137  rulebook/pairs/$JS_ID/16/good.cjs
43c632ba0c005d5e80a54d654337c2f13a1beec15ba0de42a18c150513d58077  rulebook/pairs/$JS_ID/17/bad.cjs
834dc160d9d7439ed786b0cca3bc5c15b27453ab4cf7342369a597d75c2e9fcc  rulebook/pairs/$JS_ID/17/good.cjs
884d0c85acd759fcff4fe7d28cf3368aeb4a54453bd687cb2806083a75050c50  rulebook/pairs/$JS_ID/18/bad.cjs
86acc1d5442365957d1fa2c1a3966a3d1d0fbbcb8ef208317f4860cb7fbc43ba  rulebook/pairs/$JS_ID/18/good.cjs
SUMS

# ---- web.testing
WEB_ID=$(next_id web.testing)
export WEB_ID
STATEMENT='Name in the story tool'\''s config only addons that the project depends on.'
gragas rule new --concern web.testing --statement "$STATEMENT" --strength must --source eslint-plugin-storybook --apply
once rulebook/program/web/rules/testing.jsonl "\"id\":\"$WEB_ID\""
mkdir -p "rulebook/pairs/$WEB_ID/1/bad/.storybook"
cat > "rulebook/pairs/$WEB_ID/1/bad/.storybook/main.js" <<'PAIR'
export default { addons: ["@storybook/addon-docs"] };
PAIR
mkdir -p "rulebook/pairs/$WEB_ID/1/bad"
cat > "rulebook/pairs/$WEB_ID/1/bad/package.json" <<'PAIR'
{ "name": "shop", "private": true }
PAIR
mkdir -p "rulebook/pairs/$WEB_ID/1/good/.storybook"
cat > "rulebook/pairs/$WEB_ID/1/good/.storybook/main.js" <<'PAIR'
export default { addons: ["@storybook/addon-docs"] };
PAIR
mkdir -p "rulebook/pairs/$WEB_ID/1/good"
cat > "rulebook/pairs/$WEB_ID/1/good/package.json" <<'PAIR'
{ "name": "shop", "private": true, "devDependencies": { "@storybook/addon-docs": "10.0.0" } }
PAIR
sha256sum -c - <<SUMS
7e7b4f3d96c093842b5ec4e5e7a2d840928f207e50876e9eae12cca6de120cc6  rulebook/pairs/$WEB_ID/1/bad/.storybook/main.js
601b8ef9a33fb29e8872a3c31c8bcf55e3d4b752e6c9e0de14763e44df90d0e5  rulebook/pairs/$WEB_ID/1/bad/package.json
7e7b4f3d96c093842b5ec4e5e7a2d840928f207e50876e9eae12cca6de120cc6  rulebook/pairs/$WEB_ID/1/good/.storybook/main.js
5d833135a16c87761da97c4ed6a515a30dd326adc762c90316481d70515de230  rulebook/pairs/$WEB_ID/1/good/package.json
SUMS

# ---- the fields of each line that the command does not write, and each rule's path scope
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const specs = [{"var":"JS_ID","file":"rulebook/lang/ts/rules/lint.jsonl","paths":["**/*.js","**/*.mjs","**/*.cjs","**/*.jsx"],"statement":"Report as errors in JavaScript files, which no compiler checks, the linter's core rules against code that fails or misleads at run time.","source":"eslint-docs","tags":["lang","ts","ts.lint","subject.bugs","subject.checks"],"reasoning":{"definition":"The set is the part of ESLint's recommended set that typescript-eslint turns off for TypeScript files: an assignment to a constant, a function or a class, a name declared twice, a name that nothing declares, code that no path reaches and the like. A file that ends in .js, .mjs, .cjs or .jsx gets none of the compiler's checks, so the linter holds them there.","pros":["Each of these fails when the code runs, or does something other than what it reads as, and a JavaScript file has no other check that says so."],"cons":["The rule on undeclared names needs the globals that the project's own config declares, and a preset cannot carry them."]},"bindings":[{"tool":"eslint","target":"source","entry":"constructor-super","severity":"error","rung":1,"run_point":"commit","pair":1,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"getter-return","severity":"error","rung":1,"run_point":"commit","pair":2,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-class-assign","severity":"error","rung":1,"run_point":"commit","pair":3,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-const-assign","severity":"error","rung":1,"run_point":"commit","pair":4,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-dupe-args","severity":"error","rung":1,"run_point":"commit","pair":5,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-dupe-class-members","severity":"error","rung":1,"run_point":"commit","pair":6,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-dupe-keys","severity":"error","rung":1,"run_point":"commit","pair":7,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-func-assign","severity":"error","rung":1,"run_point":"commit","pair":8,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-import-assign","severity":"error","rung":1,"run_point":"commit","pair":9,"pair_path":"src/item.mjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-new-native-nonconstructor","severity":"error","rung":1,"run_point":"commit","pair":10,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-obj-calls","severity":"error","rung":1,"run_point":"commit","pair":11,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-redeclare","severity":"error","rung":1,"run_point":"commit","pair":12,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-setter-return","severity":"error","rung":1,"run_point":"commit","pair":13,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-this-before-super","severity":"error","rung":1,"run_point":"commit","pair":14,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-undef","severity":"error","rung":1,"run_point":"commit","pair":15,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read. Reads the globals the project's own config declares; with none declared, a runtime's own names are reported."},{"tool":"eslint","target":"source","entry":"no-unreachable","severity":"error","rung":1,"run_point":"commit","pair":16,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-unsafe-negation","severity":"error","rung":1,"run_point":"commit","pair":17,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."},{"tool":"eslint","target":"source","entry":"no-with","severity":"error","rung":1,"run_point":"commit","pair":18,"pair_path":"src/item.cjs","misses":"Reads .js, .mjs, .cjs and .jsx files alone; TypeScript files are not read."}]},{"var":"WEB_ID","file":"rulebook/program/web/rules/testing.jsonl","paths":["**/.storybook/main.js","**/.storybook/main.cjs","**/.storybook/main.mjs","**/.storybook/main.ts"],"statement":"Name in the story tool's config only addons that the project depends on.","source":"eslint-plugin-storybook","tags":["program","web","web.testing","subject.testing"],"reasoning":{"definition":"An addon that the config under .storybook names stands in the dependencies of the project's package.json.","pros":["An addon that is named and not installed fails when the story tool starts, not when the change that names it is made."],"cons":["A config that names an addon in a way the linter cannot read, such as through a variable, is not checked."]},"bindings":[{"tool":"eslint","target":"source","entry":"storybook/no-uninstalled-addons","severity":"error","rung":1,"run_point":"commit","pair":1,"pair_path":".storybook/main.js","misses":"Reads the addons written in the config file itself, against the package.json of the folder the linter runs in. A config that ignores .storybook/** never runs it."}]}];
const read = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
const write = (f, rows) => fs.writeFileSync(f, rows.map((l) => l + '\n').join(''));
const add = (f, ...rows) => write(f, [...read(f), ...rows.map((r) => JSON.stringify(r))]);
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
for (const s of specs) {
  const id = process.env[s.var];
  const n = 1 + Math.max(...read('rulebook/scopes.jsonl').map((l) => Number(JSON.parse(l).scope_id.slice(2))));
  const scope = 's-' + n;
  const tag = 'path.' + scope;
  assert.ok(!read('rulebook/tags.jsonl').some((l) => JSON.parse(l).tag_id === tag), tag + ' is taken');
  add('rulebook/tags.jsonl', { description: s.paths.join(' '), dimension_id: 'path', tag_id: tag });
  add('rulebook/tag_matchers.jsonl', ...s.paths.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: tag })));
  add('rulebook/scopes.jsonl', { description: '[] [' + s.paths.map((p) => JSON.stringify(p)).join(' ') + '] []', scope_id: scope });
  add('rulebook/scope_tags.jsonl', { is_excluded: false, scope_id: scope, tag_id: tag });

  const rows = read(s.file);
  const at = rows.findIndex((l) => JSON.parse(l).id === id);
  const rule = JSON.parse(rows[at]);
  assert.equal(rule.statement, s.statement);
  assert.equal((rule.pairs ?? []).length, 0);
  assert.equal((rule.bindings ?? []).length, 0);
  rule.files = s.paths;
  rule.scopes = [scope];
  rule.tags = s.tags;
  rule.reasoning = s.reasoning;
  rule.sources = [{ ref: s.source, backs: 'statement' }];
  rule.pairs = s.bindings.map((b) => ({ number: b.pair, target: 'source' }));
  rule.bindings = s.bindings;
  assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
  rows[at] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
  write(s.file, rows);
}
JS

# ---- react.components.3: words alone, on what its react/no-danger entry does not see
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const file = 'rulebook/framework/react/rules/components.jsonl';
const rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
const at = rows.findIndex((l) => JSON.parse(l).id === 'react.components.3');
const rule = JSON.parse(rows[at]);
const b = rule.bindings.filter((x) => x.tool === 'eslint' && x.entry === 'react/no-danger');
assert.equal(b.length, 1);
assert.equal(b[0].misses, undefined);
assert.equal(b[0].options, undefined);
b[0].misses = 'Reads dangerouslySetInnerHTML only where it is written as an attribute, and only on a lowercase (DOM) tag. On a component and through a spread it is not seen; @eslint-react/dom-no-dangerously-set-innerhtml beside it reports those as a warning.';
rows[at] = JSON.stringify(rule);
fs.writeFileSync(file, rows.map((l) => l + '\n').join(''));
JS

# ---- the decision rows, then the step to trial
decision() { # id of the rule, slug, source, title, text
  ID="$1" SLUG="$2" SOURCE="$3" TITLE="$4" TEXT="$5" node -e '
const e = process.env;
process.stdout.write(JSON.stringify({ cited_bindings: [], cited_rules: [e.ID], cited_sources: [e.SOURCE], decided_on: "2027-01-02",
  decision_id: e.SLUG, position: null, rejected: [], text: e.TEXT, title: e.TITLE, who: "hand edit" }) + "\n");' >> rulebook/decisions.jsonl
}
decision "$JS_ID" "decide-new-${JS_ID//./-}" eslint-docs "$JS_ID enters the book as proposed" 'JavaScript files get no compiler check, so the linter'\''s core rules against code that fails at run time are the one thing that reads them. The rule names the files by their endings and leaves TypeScript files out.'
decision "$JS_ID" "decide-trial-${JS_ID//./-}" eslint-docs "$JS_ID enters trial" 'ESLint holds the eighteen core rules, each with an example pair, and the first pair shows that a TypeScript file with the same text is not read. On trial the check counts; a release holds it on trial before it can be active.'
decision "$WEB_ID" "decide-new-${WEB_ID//./-}" eslint-plugin-storybook "$WEB_ID enters the book as proposed" 'A named addon that is not installed is found only when the story tool starts. The linter plugin of the story tool reads the config beside package.json and finds it at the change.'
decision "$WEB_ID" "decide-trial-${WEB_ID//./-}" eslint-plugin-storybook "$WEB_ID enters trial" 'ESLint holds it with one rule of the story tool linter plugin and one example pair. On trial the check counts; a release holds it on trial before it can be active.'
gragas validate --apply
gragas rule promote "$JS_ID" --decision "decide-trial-${JS_ID//./-}" --apply
gragas rule promote "$WEB_ID" --decision "decide-trial-${WEB_ID//./-}" --apply
gragas validate
echo "rules: $JS_ID $WEB_ID"
git status --short
git diff --stat
