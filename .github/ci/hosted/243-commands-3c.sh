#!/bin/sh
# Third file of this issue. Runs after 243-commands.sh, from the rulebook's top. The other issue's command file is out of use.
# Adds lambda.runtime.2 as proposed, with its entry and pair.
set -eu
# The ids are checked before anything is written.
grep -qx 'service.contract.26' rulebook/ids.lock || { echo 'Run 243-commands.sh first.' >&2; exit 1; }
if grep -qx 'lambda\.runtime\.2' rulebook/ids.lock; then echo 'The id is taken: stop.' >&2; exit 1; fi
node - <<'JS'
const fs = require('node:fs');
const p = 'rulebook/sources.jsonl';
const lines = fs.readFileSync(p, 'utf8').split('\n').filter(Boolean);
const adds = [
  { kind: 'vendor-document', locator: 'url:https://docs.aws.amazon.com/lambda/latest/dg/nodejs-handler.html', source_id: 'aws-lambda-nodejs-handler', title: 'AWS Lambda: Define Lambda function handler in Node.js' },
  { kind: 'vendor-document', locator: 'url:https://github.com/aws/aws-lambda-nodejs-runtime-interface-client/blob/962ed28eefbc052389c4de4366b1c0c49ee08a13/src/function/callback-deprecation.ts', source_id: 'aws-lambda-nodejs-runtime-callback', title: 'AWS Lambda Node.js runtime: which handlers count as callback handlers' },
];
for (const add of adds) {
  if (lines.some((l) => JSON.parse(l).source_id === add.source_id)) continue;
  let i = lines.findIndex((l) => JSON.parse(l).source_id > add.source_id);
  if (i < 0) i = lines.length;
  lines.splice(i, 0, JSON.stringify(add));
}
fs.writeFileSync(p, lines.join('\n') + '\n');
JS
LAMBDA="Give a Node.js Lambda handler that doesn't stream its response no callback parameter: take at most the event and the context, and return a promise."
export LAMBDA
gragas rule new --concern lambda.runtime --statement "$LAMBDA" --strength should --source aws-lambda-nodejs-handler --apply
node - <<'JS'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ');
const edit = (p, statement, rid, neighbour, fill) => {
  let rows = fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const found = rows.filter((r) => r.statement === statement);
  assert.equal(found.length, 1);
  const d = found[0];
  assert.equal(d.id, rid);
  fill(d);
  d.files = rows.find((r) => r.id === neighbour).files;
  d.scopes = ['s-6'];
  assert.deepEqual(Object.keys(d).filter((k) => !keys.includes(k)), []);
  const ordered = Object.fromEntries(keys.filter((k) => k in d).map((k) => [k, d[k]]));
  rows = rows.map((r) => (r === d ? ordered : r));
  fs.writeFileSync(p, rows.map((r) => JSON.stringify(r) + '\n').join(''));
};
const pair = (rid, n, file, bad, good) => {
  const q = `rulebook/pairs/${rid}/${n}`;
  fs.mkdirSync(q, { recursive: true });
  fs.writeFileSync(`${q}/bad.${file}`, bad);
  fs.writeFileSync(`${q}/good.${file}`, good);
};
const entry = (rid, name, value, n, pair_path, message, misses) => ({ tool: 'ast-grep', target: 'source', entry: `${rid.replaceAll('.', '-')}-${name}`, value, severity: 'error', rung: 1, run_point: 'commit', pair: n, pair_path, misses, options: { language: 'typescript', message } });

// A third parameter that counts in the handler's length.
const param = { any: [{ kind: 'required_parameter' }, { kind: 'optional_parameter' }], not: { has: { field: 'pattern', kind: 'this' } } };
const named = { has: { field: 'name', regex: '^handler$' } };
const exported = { kind: 'export_statement' };
const callback = {
  kind: 'formal_parameters',
  all: [
    { has: { nthChild: { position: 3, ofRule: param }, not: { has: { field: 'pattern', kind: 'rest_pattern' } } } },
    { not: { has: { nthChild: { position: '-n+3', ofRule: param }, has: { field: 'value', regex: '[\\s\\S]' } } } },
    { inside: { any: [
      { kind: 'function_declaration', all: [named, { inside: exported }] },
      { any: [{ kind: 'arrow_function' }, { kind: 'function_expression' }], inside: { kind: 'variable_declarator', all: [named, { inside: { kind: 'lexical_declaration', inside: exported } }] } },
    ] } },
  ],
};
const LAMBDA_ID = 'lambda.runtime.2';
edit('rulebook/cloud/lambda/rules/runtime.jsonl', process.env.LAMBDA, LAMBDA_ID, 'lambda.runtime.1', (d) => {
  d.tags = ['cloud', 'lambda', 'lambda.runtime', 'subject.running'];
  d.reasoning = {
    definition: 'AWS supports callback handlers only up to Node.js 22. The runtime counts the parameters, so a third one without a default makes a handler a callback handler, also an optional one that is never called. A response-streaming handler, wrapped in awslambda.streamifyResponse, is not one: it takes the event, the response stream and the context.',
    pros: ['The failure is found before a deploy, not when the function first starts.'],
    cons: ['A function exported as handler that is no Lambda handler, such as an error middleware of a web framework, is reported.'],
  };
  d.sources = [...d.sources, { ref: 'aws-lambda-nodejs-runtime-callback', backs: 'statement' }];
  d.pairs = [{ number: 1, target: 'source' }];
  d.bindings = [entry(LAMBDA_ID, 'callback', callback, 1, 'src/handler.ts', `${LAMBDA_ID}: a handler takes the event and the context and returns a promise`, 'Reads a function declared or assigned to an exported const named handler. A handler under another name, wrapped in a call, exported in a separate statement or in plain JavaScript is not seen.')];
});
pair(LAMBDA_ID, 1, 'ts', 'export const handler = async (event, context, callback) => {\n  callback(null, { statusCode: 200 });\n};\n', 'export const handler = async (event, context) => {\n  return { statusCode: 200 };\n};\n');
JS
