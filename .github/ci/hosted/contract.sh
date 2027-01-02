# service.contract.27 and .28: a tool contract agrees with the README beside it, and with itself, read by Conftest.
# Run with bash from the root of the repository. "add" writes both rules as proposed, three policies and their pairs.
# "promote" writes the two decisions and puts both on trial, and runs only after the hosted run has proved the pairs.
# It stops at the first thing that isn't as expected.
set -euo pipefail

# The policies. A part begins the entries that name it, below their package line.
IFS= read -r -d '' POLICIES <<'TEXT' || true
=== part head
# The files the scope names arrive as one document of their text.
files[path] := text if {
	some d in input
	regex.match(`^([A-Za-z]:)?/.*/gragas-text\.json$`, d.path)
	path := d.contents.path
	text := d.contents.contents
}

# A tool contract: each tool-contract.json that is not installed or built.
contracts contains path if {
	some path, _ in files
	regex.match(`(^|/)tool-contract\.json$`, path)
	not regex.match(`(^|/)(node_modules|dist)/`, path)
}

docs[path] := doc if {
	some path in contracts
	doc := json.unmarshal(files[path])
	is_object(doc)
}

# The mark is declared, and there is nothing to hold to it.
unread contains {"msg": "no tool-contract.json is there, and the project declares the mark tool-contract", "file": path} if {
	count(contracts) == 0
	some path, _ in files
	endswith(path, ".gragas/pin.json")
}

unread contains {"msg": sprintf("%v is not a JSON object", [path]), "file": path} if {
	some path in contracts
	not docs[path]
}
=== part guide
# The README beside the contract, without its comments and code blocks.
readme(path) := regex.replace(regex.replace(files[beside(path)], `(?s)<!--.*?-->`, " "), "(?ms)^```.*?^```[^\\n]*$", " ")

beside(path) := regex.replace(path, `[^/]*$`, "README.md")

# The text under the first heading of the second level that fits, up to the next heading of that level or above.
section(text, heading) := regex.find_all_string_submatch_n(concat("", [`(?ms)^##[ \t]+`, heading, `[^\n]*\n(.*?)(?:^##?[ \t]|\z)`]), text, 1)[0][1]
=== entry service_contract_27_tools head guide
held(doc) := [tool.name | some tool in doc.tools]

# The first name between backticks in the first cell of each row.
listed(text) := [m[1] | some m in regex.find_all_string_submatch_n("(?m)^\\|[^|`\\n]*`([^`\\n]+)`", section(text, `(?i:(?:the[ \t]+)?tools)\b`), -1)]

twice(names) := {name | some i, name in names; some j, other in names; i < j; name == other}

list(names) := concat(", ", sort(names))

deny contains {"msg": concat("", ["service.contract.27: ", u.msg]), "file": u.file} if some u in unread

deny contains {"msg": sprintf("service.contract.27: no README.md beside %v names its tools", [path]), "file": path} if {
	some path, _ in docs
	not beside(path) in object.keys(files)
}

deny contains {"msg": sprintf("service.contract.27: %v has no table of tools under a heading that begins with Tools", [beside(path)]), "file": beside(path)} if {
	some path, _ in docs
	text := readme(path)
	not lists_any(text)
}

lists_any(text) if count(listed(text)) > 0

deny contains {"msg": sprintf("service.contract.27: the table of tools in %v lacks %v", [beside(path), list(absent)]), "file": beside(path)} if {
	some path, doc in docs
	names := listed(readme(path))
	count(names) > 0
	absent := {n | some n in held(doc)} - {n | some n in names}
	count(absent) > 0
}

deny contains {"msg": sprintf("service.contract.27: the table of tools in %v names what the contract lacks: %v", [beside(path), list(extra)]), "file": beside(path)} if {
	some path, doc in docs
	extra := {n | some n in listed(readme(path))} - {n | some n in held(doc)}
	count(extra) > 0
}

deny contains {"msg": sprintf("service.contract.27: the table of tools in %v names more than once: %v", [beside(path), list(again)]), "file": beside(path)} if {
	some path, _ in docs
	again := twice(listed(readme(path)))
	count(again) > 0
}

deny contains {"msg": sprintf("service.contract.27: more than one tool of %v has the name %v", [path, list(again)]), "file": path} if {
	some path, doc in docs
	again := twice(held(doc))
	count(again) > 0
}

deny contains {"msg": sprintf("service.contract.27: a tool of %v has no name", [path]), "file": path} if {
	some path, doc in docs
	some tool in doc.tools
	not is_string(object.get(tool, "name", null))
}
=== entry service_contract_27_version head guide
# The version of the first entry under Changes: a list item or a heading that begins with one.
newest(text) := regex.find_all_string_submatch_n("(?m)^(?:[-*]|#{3,})[ \\t]+[\\[*`]*v?([0-9]+\\.[0-9]+\\.[0-9]+(?:[-+][0-9A-Za-z.+-]*[0-9A-Za-z])?)", section(text, `(?i:change(?:s|log))\b`), 1)[0][1]

deny contains {"msg": sprintf("service.contract.27: %v has no version under a heading that begins with Changes", [beside(path)]), "file": beside(path)} if {
	some path, _ in docs
	text := readme(path)
	not newest(text)
}

deny contains {"msg": sprintf("service.contract.27: the newest change in %v is %v, and contract in %v is %v", [beside(path), version, path, json.marshal(stated)]), "file": beside(path)} if {
	some path, doc in docs
	version := newest(readme(path))
	stated := object.get(doc, "contract", null)
	stated != version
}
=== entry service_contract_28_refs head
refs(doc) := {value |
	walk(doc, [at, value])
	count(at) > 0
	at[count(at) - 1] == "$ref"
	is_string(value)
}

# Every place in the document, as the list of its keys. A number in a list counts as its text, as a pointer writes it.
places(doc) := {[sprintf("%v", [key]) | some key in at] | walk(doc, [at, _])}

# A pointer in a fragment: percent signs first, then ~1 for a slash and ~0 for a tilde.
keys(ref) := [] if ref == "#"

keys(ref) := [replace(replace(part, "~1", "/"), "~0", "~") | some part in array.slice(parts, 1, count(parts))] if {
	startswith(ref, "#/")
	parts := split(urlquery.decode(replace(ref, "+", "%2B")), "/")
}

deny contains {"msg": concat("", ["service.contract.28: ", u.msg]), "file": u.file} if some u in unread

deny contains {"msg": sprintf("service.contract.28: %v holds no value at %v", [path, concat(", ", sort(lost))]), "file": path} if {
	some path, doc in docs
	there := places(doc)
	lost := {ref | some ref in refs(doc); not points(ref, there)}
	count(lost) > 0
}

points(ref, there) if keys(ref) in there
TEXT
export POLICIES

IFS= read -r -d '' DATA <<'TEXT' || true
{
 "mark": {
  "tag": "tool-contract",
  "description": "A project that keeps the contract of its tools in tool-contract.json with a README.md beside it, so the rules that hold the two together bind it."
 },
 "globs": [
  "**/tool-contract.json",
  "**/README.md",
  "**/.gragas/pin.json"
 ],
 "sources": [
  {
   "kind": "guide",
   "locator": "url:https://keepachangelog.com/en/1.1.0/",
   "source_id": "keep-a-changelog",
   "title": "Keep a Changelog 1.1.0",
   "verified": "2027-01-02"
  },
  {
   "kind": "standard",
   "locator": "rfc:6901",
   "source_id": "rfc-6901",
   "title": "RFC 6901: JavaScript Object Notation (JSON) Pointer",
   "verified": "2027-01-02"
  },
  {
   "kind": "guide",
   "locator": "url:https://github.com/RichardLitt/standard-readme/blob/main/spec.md",
   "source_id": "standard-readme",
   "title": "Standard Readme: the specification",
   "verified": "2027-01-02"
  }
 ],
 "entries": [
  {
   "rule": "service.contract.27",
   "entry": "service_contract_27_tools",
   "pair": 1,
   "pair_path": "README.md"
  },
  {
   "rule": "service.contract.27",
   "entry": "service_contract_27_version",
   "pair": 2,
   "pair_path": "README.md"
  },
  {
   "rule": "service.contract.28",
   "entry": "service_contract_28_refs",
   "pair": 1,
   "pair_path": "tool-contract.json"
  }
 ],
 "misses": {
  "service_contract_27_tools": "Only the names of the tools, each the first word between backticks in the first cell of a row, in the tables under the first heading of the second level that begins with Tools or The tools. What the README says of a tool, its error codes, and the rules and conventions it repeats are not compared with the contract. That the contract is what the program serves is not seen.",
  "service_contract_27_version": "Only that the field contract holds the version of the first entry under the first heading of the second level that begins with Changes or Changelog. That the entries stand newest first, that a change to the contract has an entry, and a version the README names elsewhere, as in a status line, are not checked. An entry with no version of three numbers, such as Unreleased, is passed over.",
  "service_contract_28_refs": "Only that the pointer leads to a value, not that the value is a schema or the right one. A reference to another file, and one by an anchor's name, are red, since neither is a place in the document by its path. A $ref inside an example is read as one too. A $ref whose value is not text, such as a number or null, is passed over."
 },
 "rules": {
  "service.contract.27": {
   "statement": "List in the README beside a tool contract exactly the tools the contract has, and keep the contract's version equal to the newest entry of the README's changes.",
   "first": "keep-a-changelog",
   "reasoning": {
    "definition": "The contract is the file tool-contract.json: its field tools is a list of tools, each with a name, and its field contract is its version. The README.md in the same folder lists the tools in a table under a heading that begins with Tools or The tools, each name between backticks in the first cell, and its changes under a heading that begins with Changes or Changelog, the newest first, each entry beginning with its version. A tool named twice on either side fails. The rule binds a project that declares the mark tool-contract, and there a contract that is missing or does not parse fails.",
    "pros": [
     "People read the README and programs read the contract, so a tool that only one of them names is a promise to half of the readers.",
     "A change to the contract that forgets its entry, or an entry that forgets the contract, is red in the same commit."
    ],
    "cons": [
     "Where the mark is declared, the policies end the run red while the rule is on trial too, since the tool has no softer level for a policy that refuses.",
     "The names of the files, of two fields and of two headings are fixed."
    ]
   },
   "sources": [
    {
     "ref": "keep-a-changelog",
     "where": "guiding principles: there should be an entry for every single version, and the latest version comes first",
     "backs": "statement"
    },
    {
     "ref": "standard-readme",
     "where": "API: describe exported functions and objects",
     "backs": "statement"
    },
    {
     "ref": "docs-reasons-stated",
     "where": "docs.links.4: a restated fact goes stale in one of its two places",
     "backs": "statement"
    }
   ],
   "relates": [
    "service.contract.1",
    "docs.freshness.4"
   ]
  },
  "service.contract.28": {
   "statement": "Point every $ref in a tool contract at a value that the same document holds.",
   "first": "rfc-6901",
   "reasoning": {
    "definition": "The contract is the file tool-contract.json. Each $ref in it is a fragment with a JSON Pointer, such as #/shapes/order, and the pointer leads to a value in the same file. The rule binds a project that declares the mark tool-contract, and there a contract that is missing or does not parse fails.",
    "pros": [
     "A reader of the contract that meets a pointer to nothing has no schema for that tool, and finds out only when it is called."
    ],
    "cons": [
     "Where the mark is declared, the policies end the run red while the rule is on trial too, since the tool has no softer level for a policy that refuses.",
     "A contract that is split over several files cannot declare the mark."
    ]
   },
   "sources": [
    {
     "ref": "rfc-6901",
     "where": "section 7: a pointer that references a nonexistent value is an error condition, and its evaluation fails to complete",
     "backs": "statement"
    }
   ],
   "relates": [
    "service.contract.1",
    "service.contract.3"
   ]
  }
 }
}
TEXT
export DATA

# rows check | rows source | rows rest: every mode works its change out first, and stops before it writes anything when
# one thing isn't as expected. "source" writes the sources the commands below ask for.
rows() {
node - "$1" <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const mode = process.argv[2];
const files = new Map();
const read = (path) => files.get(path) ?? fs.readFileSync(path, 'utf8');
const rowsOf = (file) => read('rulebook/' + file).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const append = (file, rows, key) => {
  const held = rowsOf(file);
  for (const row of rows) assert.ok(!held.some((h) => h[key] === row[key]), file + ' holds ' + row[key]);
  files.set('rulebook/' + file, read('rulebook/' + file) + rows.map((r) => JSON.stringify(r) + '\n').join(''));
};
const data = JSON.parse(process.env.DATA);
const ids = Object.keys(data.rules);

// The tool this needs is locked.
const lock = JSON.parse(read('plugins/lock.json'));
assert.ok(lock.plugins.some((p) => p.name === 'conftest' && p.version === '5.0.0'), 'plugins/lock.json holds no conftest 5.0.0');
assert.ok(read('tools.yaml').includes('\n  conftest@5.0.0: '), 'tools.yaml has no line for conftest 5.0.0');
assert.ok(rowsOf('tools.jsonl').some((r) => r.tool_id === 'conftest'), 'tools.jsonl has no conftest');
assert.ok(rowsOf('sources.jsonl').some((r) => r.source_id === 'docs-reasons-stated'), 'sources.jsonl has no docs-reasons-stated');

// The policies, each with the parts it names.
const parts = {};
const regos = {};
for (const block of process.env.POLICIES.split(/^=== /m).slice(1)) {
  const [, kind, name, uses, body] = block.match(/^(part|entry) (\w+)((?: \w+)*)\n([\s\S]*)$/);
  if (kind === 'part') parts[name] = body;
  else regos[name] = ['package gragas.' + name + '\n', ...uses.split(' ').filter(Boolean).map((p) => { assert.ok(parts[p], p); return parts[p]; }), body].join('\n');
}
assert.deepEqual(Object.keys(regos).sort(), data.entries.map((e) => e.entry).sort());
assert.deepEqual(Object.keys(data.misses).sort(), data.entries.map((e) => e.entry).sort());

const book = 'rulebook/program/service/rules/contract.jsonl';
const lines = read(book).split('\n').filter(Boolean);
const rules = lines.map((l) => JSON.parse(l));
const ruleOf = (id) => rules.find((r) => r.id === id);
for (const id of ids) {
  if (mode === 'rest') {
    assert.equal(ruleOf(id)?.status, 'proposed', id + ' is not proposed');
    assert.equal(ruleOf(id).statement, data.rules[id].statement);
    assert.ok(!ruleOf(id).bindings?.length, id + ' has a binding');
  } else assert.ok(!ruleOf(id), id + ' is there already');
}

if (mode !== 'rest') {
  // A source that is there already has to be the same one.
  const held = rowsOf('sources.jsonl');
  const there = (s) => held.find((h) => h.source_id === s.source_id);
  for (const s of data.sources) if (there(s)) assert.equal(there(s).locator, s.locator, s.source_id + ' is another source');
  append('sources.jsonl', data.sources.filter((s) => !there(s)), 'source_id');
} else {
  // Both rules have one scope: the files their policies read, and the mark, so they bind a project that declares it.
  const scope = 's-' + (Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2)))) + 1);
  const place = Math.max(0, ...rowsOf('tags.jsonl').filter((t) => t.dimension_id === 'mark').map((t) => t.position)) + 1;
  append('tags.jsonl', [
    { description: data.mark.description, dimension_id: 'mark', name: data.mark.tag, position: place, tag_id: data.mark.tag },
    { description: data.globs.join(' '), dimension_id: 'path', tag_id: 'path.' + scope },
  ], 'tag_id');
  append('tag_matchers.jsonl', data.globs.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: 'path.' + scope })), 'tag_id');
  const words = (list) => list.map((g) => JSON.stringify(g)).join(' ');
  append('scopes.jsonl', [{ description: '[] [' + words(data.globs) + '] [' + words([data.mark.tag]) + ']', scope_id: scope }], 'scope_id');
  append('scope_tags.jsonl', [data.mark.tag, 'path.' + scope].map((tag_id) => ({ is_excluded: false, scope_id: scope, tag_id })), 'scope_id');

  const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
  for (const id of ids) {
    const rule = ruleOf(id);
    const fresh = data.rules[id];
    const bindings = data.entries.filter((e) => e.rule === id).map((e) => ({
      tool: 'conftest', target: 'config', entry: e.entry, options: { rego: regos[e.entry], read: 'lines' },
      severity: 'error', rung: 2, run_point: 'commit', pair: e.pair, pair_path: e.pair_path, misses: data.misses[e.entry],
    }));
    Object.assign(rule, {
      files: ['repository'], scopes: [scope], tags: ['program', 'service', 'service.contract', 'subject.compatibility'],
      reasoning: fresh.reasoning, sources: fresh.sources, relations: { relates: fresh.relates },
      pairs: bindings.map((b) => ({ number: b.pair, target: b.target })), bindings,
    });
    assert.deepEqual(rule.pairs.map((p) => p.number), rule.pairs.map((_, i) => i + 1));
    assert.deepEqual(Object.keys(rule).filter((k) => !keys.includes(k)), []);
    lines[rules.indexOf(rule)] = JSON.stringify(Object.fromEntries(keys.filter((k) => k in rule).map((k) => [k, rule[k]])));
  }
  files.set(book, lines.map((l) => l + '\n').join(''));
}
if (mode !== 'check') for (const [path, text] of files) fs.writeFileSync(path, text);
JS
}

add() {
# Everything is checked before anything is written.
for id in service.contract.1 service.contract.3 service.contract.26 docs.freshness.4; do
  grep -qxF "$id" rulebook/ids.lock || { echo "$id is not there." >&2; exit 1; }
done
for id in service.contract.27 service.contract.28; do
  if grep -qxF "$id" rulebook/ids.lock; then echo "$id is taken." >&2; exit 1; fi
  [ ! -e "rulebook/pairs/$id" ] || { echo "pairs of $id are there already." >&2; exit 1; }
done
if grep -qF '"tag_id":"tool-contract"' rulebook/tags.jsonl; then echo 'The mark tool-contract is taken.' >&2; exit 1; fi
rows check

# 1. The sources, the new rules by their command, then the rest of the rows
rows source
gragas rule new --concern service.contract --strength must --source keep-a-changelog --statement "List in the README beside a tool contract exactly the tools the contract has, and keep the contract's version equal to the newest entry of the README's changes." --apply
grep -qxF service.contract.27 rulebook/ids.lock
gragas rule new --concern service.contract --strength must --source rfc-6901 --statement "Point every \$ref in a tool contract at a value that the same document holds." --apply
grep -qxF service.contract.28 rulebook/ids.lock
rows rest

# 2. The pairs. Each is a small contract with its README.
mkdir -p rulebook/pairs/service.contract.27/1/bad \
  rulebook/pairs/service.contract.27/1/good \
  rulebook/pairs/service.contract.27/2/bad \
  rulebook/pairs/service.contract.27/2/good \
  rulebook/pairs/service.contract.28/1/bad \
  rulebook/pairs/service.contract.28/1/good
cat > rulebook/pairs/service.contract.27/1/good/tool-contract.json <<'PAIR'
{
  "contract": "1.2.0",
  "tools": [
    {
      "name": "orders_list",
      "output": {
        "type": "array",
        "items": {
          "$ref": "#/shapes/order"
        }
      }
    },
    {
      "name": "orders_refund",
      "output": {
        "$ref": "#/shapes/refund"
      }
    }
  ],
  "shapes": {
    "order": {
      "type": "object",
      "required": [
        "id"
      ]
    },
    "refund": {
      "type": "object",
      "required": [
        "id",
        "amount"
      ]
    }
  }
}
PAIR
cat > rulebook/pairs/service.contract.27/1/good/README.md <<'PAIR'
# The tool contract

`tool-contract.json` holds the same tools for programs.

## The tools

| Tool | What it does |
| --- | --- |
| `orders_list` | Lists the orders of a shop |
| `orders_refund` | Pays an order back, once |

## Changes

- 1.2.0: adds `orders_refund`
- 1.1.0: `orders_list` takes a cursor
PAIR
cat > rulebook/pairs/service.contract.27/1/bad/tool-contract.json <<'PAIR'
{
  "contract": "1.2.0",
  "tools": [
    {
      "name": "orders_list",
      "output": {
        "type": "array",
        "items": {
          "$ref": "#/shapes/order"
        }
      }
    },
    {
      "name": "orders_refund",
      "output": {
        "$ref": "#/shapes/refund"
      }
    }
  ],
  "shapes": {
    "order": {
      "type": "object",
      "required": [
        "id"
      ]
    },
    "refund": {
      "type": "object",
      "required": [
        "id",
        "amount"
      ]
    }
  }
}
PAIR
cat > rulebook/pairs/service.contract.27/1/bad/README.md <<'PAIR'
# The tool contract

`tool-contract.json` holds the same tools for programs.

## The tools

| Tool | What it does |
| --- | --- |
| `orders_list` | Lists the orders of a shop |

## Changes

- 1.2.0: adds `orders_refund`
- 1.1.0: `orders_list` takes a cursor
PAIR
cat > rulebook/pairs/service.contract.27/2/good/tool-contract.json <<'PAIR'
{
  "contract": "1.2.0",
  "tools": [
    {
      "name": "orders_list",
      "output": {
        "type": "array",
        "items": {
          "$ref": "#/shapes/order"
        }
      }
    },
    {
      "name": "orders_refund",
      "output": {
        "$ref": "#/shapes/refund"
      }
    }
  ],
  "shapes": {
    "order": {
      "type": "object",
      "required": [
        "id"
      ]
    },
    "refund": {
      "type": "object",
      "required": [
        "id",
        "amount"
      ]
    }
  }
}
PAIR
cat > rulebook/pairs/service.contract.27/2/good/README.md <<'PAIR'
# The tool contract

`tool-contract.json` holds the same tools for programs.

## The tools

| Tool | What it does |
| --- | --- |
| `orders_list` | Lists the orders of a shop |
| `orders_refund` | Pays an order back, once |

## Changes

- 1.2.0: adds `orders_refund`
- 1.1.0: `orders_list` takes a cursor
PAIR
cat > rulebook/pairs/service.contract.27/2/bad/tool-contract.json <<'PAIR'
{
  "contract": "1.2.0",
  "tools": [
    {
      "name": "orders_list",
      "output": {
        "type": "array",
        "items": {
          "$ref": "#/shapes/order"
        }
      }
    },
    {
      "name": "orders_refund",
      "output": {
        "$ref": "#/shapes/refund"
      }
    }
  ],
  "shapes": {
    "order": {
      "type": "object",
      "required": [
        "id"
      ]
    },
    "refund": {
      "type": "object",
      "required": [
        "id",
        "amount"
      ]
    }
  }
}
PAIR
cat > rulebook/pairs/service.contract.27/2/bad/README.md <<'PAIR'
# The tool contract

`tool-contract.json` holds the same tools for programs.

## The tools

| Tool | What it does |
| --- | --- |
| `orders_list` | Lists the orders of a shop |
| `orders_refund` | Pays an order back, once |

## Changes

- 1.3.0: an order holds its currency
- 1.2.0: adds `orders_refund`
- 1.1.0: `orders_list` takes a cursor
PAIR
cat > rulebook/pairs/service.contract.28/1/good/tool-contract.json <<'PAIR'
{
  "contract": "1.2.0",
  "tools": [
    {
      "name": "orders_list",
      "output": {
        "type": "array",
        "items": {
          "$ref": "#/shapes/order"
        }
      }
    },
    {
      "name": "orders_refund",
      "output": {
        "$ref": "#/shapes/refund"
      }
    }
  ],
  "shapes": {
    "order": {
      "type": "object",
      "required": [
        "id"
      ]
    },
    "refund": {
      "type": "object",
      "required": [
        "id",
        "amount"
      ]
    }
  }
}
PAIR
cat > rulebook/pairs/service.contract.28/1/good/README.md <<'PAIR'
# The tool contract

`tool-contract.json` holds the same tools for programs.

## The tools

| Tool | What it does |
| --- | --- |
| `orders_list` | Lists the orders of a shop |
| `orders_refund` | Pays an order back, once |

## Changes

- 1.2.0: adds `orders_refund`
- 1.1.0: `orders_list` takes a cursor
PAIR
cat > rulebook/pairs/service.contract.28/1/bad/tool-contract.json <<'PAIR'
{
  "contract": "1.2.0",
  "tools": [
    {
      "name": "orders_list",
      "output": {
        "type": "array",
        "items": {
          "$ref": "#/shapes/order"
        }
      }
    },
    {
      "name": "orders_refund",
      "output": {
        "$ref": "#/shapes/refunds"
      }
    }
  ],
  "shapes": {
    "order": {
      "type": "object",
      "required": [
        "id"
      ]
    },
    "refund": {
      "type": "object",
      "required": [
        "id",
        "amount"
      ]
    }
  }
}
PAIR
cat > rulebook/pairs/service.contract.28/1/bad/README.md <<'PAIR'
# The tool contract

`tool-contract.json` holds the same tools for programs.

## The tools

| Tool | What it does |
| --- | --- |
| `orders_list` | Lists the orders of a shop |
| `orders_refund` | Pays an order back, once |

## Changes

- 1.2.0: adds `orders_refund`
- 1.1.0: `orders_list` takes a cursor
PAIR
sha256sum -c - <<'SUMS'
ec4d28dd16e276f27aeba6b0fcb2e273e40b48ac64ad9ec2600c2334e1259fc2  rulebook/pairs/service.contract.27/1/good/tool-contract.json
da45663a5551b3a540a45d2a3de654656fe4813e96f1ab2c408a4b8716c6271b  rulebook/pairs/service.contract.27/1/good/README.md
ec4d28dd16e276f27aeba6b0fcb2e273e40b48ac64ad9ec2600c2334e1259fc2  rulebook/pairs/service.contract.27/1/bad/tool-contract.json
8f16583f43671cc2583020b428fa63e7ec0832a183aa5891acc32d5bc5b06a6f  rulebook/pairs/service.contract.27/1/bad/README.md
ec4d28dd16e276f27aeba6b0fcb2e273e40b48ac64ad9ec2600c2334e1259fc2  rulebook/pairs/service.contract.27/2/good/tool-contract.json
da45663a5551b3a540a45d2a3de654656fe4813e96f1ab2c408a4b8716c6271b  rulebook/pairs/service.contract.27/2/good/README.md
ec4d28dd16e276f27aeba6b0fcb2e273e40b48ac64ad9ec2600c2334e1259fc2  rulebook/pairs/service.contract.27/2/bad/tool-contract.json
102328f16b7b480d3d9cca3f51e8eb6419a1ae4b5cd8282a112a09644c906be4  rulebook/pairs/service.contract.27/2/bad/README.md
ec4d28dd16e276f27aeba6b0fcb2e273e40b48ac64ad9ec2600c2334e1259fc2  rulebook/pairs/service.contract.28/1/good/tool-contract.json
da45663a5551b3a540a45d2a3de654656fe4813e96f1ab2c408a4b8716c6271b  rulebook/pairs/service.contract.28/1/good/README.md
981f6d277e6012a77efc9373ade8be9f95e4f16c39404465dcd8648e4f7af88f  rulebook/pairs/service.contract.28/1/bad/tool-contract.json
da45663a5551b3a540a45d2a3de654656fe4813e96f1ab2c408a4b8716c6271b  rulebook/pairs/service.contract.28/1/bad/README.md
SUMS

gragas validate --apply
gragas validate
git status --short
git diff --stat
}

promote() {
for id in service.contract.27 service.contract.28; do
  grep -F "\"id\":\"$id\"" rulebook/program/service/rules/contract.jsonl | grep -qF '"status":"proposed"' || { echo "$id is not proposed: run add first." >&2; exit 1; }
done
for id in decide-trial-service-contract-27 decide-trial-service-contract-28; do
  if grep -qF "\"decision_id\":\"$id\"" rulebook/decisions.jsonl; then echo "$id is already written." >&2; exit 1; fi
done
cat >> rulebook/decisions.jsonl <<'ROW'
{"cited_bindings":[],"cited_rules":["service.contract.27"],"cited_sources":["docs-reasons-stated","keep-a-changelog","standard-readme"],"decided_on":"2027-01-02","decision_id":"decide-trial-service-contract-27","position":null,"rejected":["An option for the names of the files and headings: a project sets such a thing in a file of a fixed name, and here the contract is that file.","A count of tools or of error codes: the number says nothing that the names do not."],"text":"Two Conftest policies hold the README beside a tool contract to it, in a project that declares the mark tool-contract: one for the names of the tools, one for the version of the newest change. Each has a pair, which the hosted run has proved.","title":"service.contract.27 enters trial","who":"hand edit"}
{"cited_bindings":[],"cited_rules":["service.contract.28"],"cited_sources":["rfc-6901"],"decided_on":"2027-01-02","decision_id":"decide-trial-service-contract-28","position":null,"rejected":["A schema tool in its place: the contract is no schema document, and its references stand inside a form of its own."],"text":"One Conftest policy holds each $ref in a tool contract to a value in the same document, in a project that declares the mark tool-contract. It has a pair, which the hosted run has proved.","title":"service.contract.28 enters trial","who":"hand edit"}
ROW
gragas rule promote service.contract.27 --decision decide-trial-service-contract-27 --apply
gragas rule promote service.contract.28 --decision decide-trial-service-contract-28 --apply
gragas validate
git diff --stat
}

case "${1-}" in
add) add ;;
promote) promote ;;
*) echo 'say add or promote' >&2; exit 2 ;;
esac
