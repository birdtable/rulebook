#!/bin/sh
# First of two. From the rulebook's top, on the head that holds the branch.
set -eu
grep -q '"source_id":"google-aip-136"' rulebook/sources.jsonl || node - <<'JS'
const fs = require('node:fs');
const p = 'rulebook/sources.jsonl';
const lines = fs.readFileSync(p, 'utf8').split('\n').filter(Boolean);
const add = { kind: 'standard', locator: 'url:https://google.aip.dev/136', source_id: 'google-aip-136', title: 'AIP-136: Custom methods (Google API Improvement Proposals)' };
let i = lines.findIndex((l) => JSON.parse(l).source_id > add.source_id);
if (i < 0) i = lines.length;
lines.splice(i, 0, JSON.stringify(add));
fs.writeFileSync(p, lines.join('\n') + '\n');
JS
STATEMENT='Where a contract writes a command as a route under /commands/, take it by POST alone, and name it by what it does in the domain, never by create, read, update or delete.'
export STATEMENT
gragas rule new --concern service.contract --statement "$STATEMENT" --strength should --source google-aip-136 --apply
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const p = 'rulebook/program/service/rules/contract.jsonl';
let rows = fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const found = rows.filter((r) => r.statement === process.env.STATEMENT);
assert.equal(found.length, 1);
const d = found[0];
const rid = d.id;
const slug = rid.replaceAll('.', '-');
assert.equal(rid, 'service.contract.26');
const row = (name, n, value, misses) => ({ tool: 'spectral', target: 'api-spec', entry: `${slug}-${name}`, value, severity: 'error', rung: 1, run_point: 'commit', pair: n, pair_path: 'openapi.yaml', misses });
d.bindings = [
  row('command-post', 1, { given: '$.paths[?(@property.match(/\\/commands\\//))]', message: `${rid}: a command is taken by POST alone`, then: ['get', 'put', 'patch', 'delete', 'options', 'head', 'trace'].map((field) => ({ field, function: 'falsy' })) }, 'Reads the paths that hold /commands/; a command written as another route is not seen.'),
  row('command-verb', 2, { given: '$.paths[*]~', message: `${rid}: name a command by what it does in the domain, never create, read, update or delete`, then: { function: 'pattern', functionOptions: { notMatch: '/commands/(create|read|update|delete)(-|/|$)' } } }, 'Reads create, read, update and delete as the first word of the segment after /commands/, cut at a hyphen; another generic verb, another casing and a command written as another route pass.'),
];
d.pairs = [{ number: 1, target: 'api-spec' }, { number: 2, target: 'api-spec' }];
d.reasoning = { definition: "A command changes something, so it is taken by POST. Its name says what happens in the domain, which a standard method's verb does not.", pros: ['A caller reads from the name what the command does, and nothing repeats it as it would repeat a read.'], cons: ['A command whose domain word begins with one of the four, such as read-back, is reported.'] };
const near = rows.find((r) => r.id === 'service.contract.3');
d.files = near.files;
d.scopes = ['s-6'];
d.tags = ['program', 'service', 'service.contract', 'subject.compatibility'];
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
assert.deepEqual(Object.keys(d).filter((k) => !keys.includes(k)), []);
const ordered = Object.fromEntries(keys.filter((k) => k in d).map((k) => [k, d[k]]));
rows = rows.map((r) => (r === d ? ordered : r));
fs.writeFileSync(p, rows.map((r) => JSON.stringify(r) + '\n').join(''));
const doc = (path, method) => `openapi: 3.1.0\ninfo:\n  title: Orders\n  version: 1.0.0\npaths:\n  ${path}:\n    ${method}:\n      responses:\n        "200":\n          description: Done.\n`;
const good = doc('/orders/{id}/commands/cancel', 'post');
const bad = [doc('/orders/{id}/commands/cancel', 'put'), doc('/orders/{id}/commands/delete', 'post')];
bad.forEach((text, i) => {
  const q = `rulebook/pairs/${rid}/${i + 1}`;
  fs.mkdirSync(q, { recursive: true });
  fs.writeFileSync(`${q}/bad.yaml`, text);
  fs.writeFileSync(`${q}/good.yaml`, good);
});
JS
