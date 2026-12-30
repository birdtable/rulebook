import assert from "node:assert/strict";
import { test } from "node:test";
import { asRunner } from "../../runner-input.mjs";
import { check } from "../check.mjs";

const run = (files) => check(asRunner({ entries: [{ entry: "write-list" }], files }));
const code = 'const q = "insert into orders (id) values ($1)";\nconst e = "order.placed";\n';
const list = (of) => JSON.stringify({ stores: ["orders"], events: ["order.placed"], ...of });
const tree = (of) => ({ "services/shop/writer.ts": code, "services/shop/writes.json": list(), ...of });

test("a list that names what is written is clean", () => {
	assert.deepEqual(run(tree()), { findings: [], notJudged: [] });
});

for (const [name, files, message] of [
	["a write the list leaves out", { "services/shop/writes.json": list({ stores: [] }) }, /writes orders/],
	["a listed name no code says", { "services/shop/writes.json": list({ events: ["order.placed", "order.gone"] }) }, /order\.gone is listed/],
	["a flow with a service that is not there", { "services/shop/writes.json": list({ flows: { buy: ["till"] } }) }, /till, which is no service/],
]) {
	test(name, () => {
		const got = run(tree(files));
		assert.equal(got.findings.length, 1, JSON.stringify(got));
		assert.match(got.findings[0].message, message);
	});
}

test("a service with no list is red", () => {
	assert.equal(run({ "services/shop/writer.ts": code }).findings.length, 1);
});

for (const [name, files] of [
	["a list without text", { "services/shop/writes.json": null }],
	["a source file without text", { "services/shop/writer.ts": null }],
]) {
	test(`${name} is not judged`, () => {
		const got = run(tree(files));
		assert.deepEqual(got.findings, []);
		assert.equal(got.notJudged.length, 1);
	});
}

test("another service's table, read or written, is red", () => {
	const files = tree({ "services/till/pay.ts": "const q = \"select id from orders\";\n", "services/till/writes.json": JSON.stringify({ stores: [], events: [] }) });
	const got = check(asRunner({ entries: [{ entry: "own-tables" }], files }));
	assert.equal(got.findings.length, 1, JSON.stringify(got));
	assert.match(got.findings[0].message, /orders, which shop owns/);
	assert.deepEqual(check(asRunner({ entries: [{ entry: "own-tables" }], files: tree() })), { findings: [], notJudged: [] });
});

test("a terminal query outside the rendering package is red", () => {
	const entries = [{ entry: "terminal-queries", places: { rendering: "internal/ui" } }];
	const ask = "package x\nconst q = \"\\x1b]11;?\\x07\"\n";
	assert.equal(check(asRunner({ entries, files: { "cmd/main.go": ask } })).findings.length, 1);
	assert.deepEqual(check(asRunner({ entries, files: { "internal/ui/ask.go": ask, "cmd/main.go": "const red = \"\\x1b[31m\"\n" } })), { findings: [], notJudged: [] });
	assert.equal(check(asRunner({ entries: [{ entry: "terminal-queries" }], files: {} })).notJudged.length, 1);
});

test("a key function with no line, and a line with no function, are red", () => {
	const entries = [{ entry: "access-patterns", places: { "access-patterns": "access.json", "key-layer": "keys" } }];
	const files = (name) => ({ "keys/orders.ts": "export function byCustomer(id: string) {}\n", "access.json": JSON.stringify([{ pattern: "orders of a customer", function: name }]) });
	assert.deepEqual(check(asRunner({ entries, files: files("byCustomer") })), { findings: [], notJudged: [] });
	assert.equal(check(asRunner({ entries, files: files("byDay") })).findings.length, 2);
});

test("a setting short of a part, and an unlisted variable, are red", () => {
	const entries = [{ entry: "settings", places: { settings: "settings.json", "settings-doc": "SETTINGS.md" } }];
	const files = (row, code) => ({ "settings.json": JSON.stringify([row]), "SETTINGS.md": "| `APP_DIR` | a folder |\n", "main.ts": code });
	const full = { env: "APP_DIR", default: "/var", refused: "not absolute" };
	const read = "const d = process.env.APP_DIR;\n";
	assert.deepEqual(check(asRunner({ entries, files: files(full, read) })), { findings: [], notJudged: [] });
	assert.equal(check(asRunner({ entries, files: files({ env: "APP_DIR", default: "/var" }, read) })).findings.length, 1);
	assert.equal(check(asRunner({ entries, files: files(full, read + "const e = process.env.APP_OTHER;\n") })).findings.length, 1);
	assert.equal(check(asRunner({ entries, files: files(full, null) })).notJudged.length, 1);
});

test("a command of several steps with no word for a failure is red", () => {
	const entries = [{ entry: "multi-step", places: { "command-table": "commands.json" } }];
	const run = (row) => check(asRunner({ entries, files: { "commands.json": JSON.stringify([row]) } }));
	assert.deepEqual(run({ command: "restore", multiStep: true, failure: "resumes" }), { findings: [], notJudged: [] });
	assert.equal(run({ command: "restore", multiStep: true }).findings.length, 1);
	assert.equal(run({ command: "restore" }).findings.length, 1);
});

test("a record type without the header type is red", () => {
	const entries = [{ entry: "record-header", options: { records: ["Run"], "record-header": "Header" } }];
	const run = (code) => check(asRunner({ entries, files: { "records.go": code } }));
	assert.deepEqual(run("type Run struct {\n\tHeader\n}\n"), { findings: [], notJudged: [] });
	assert.equal(run("type Run struct {\n\tID string\n}\ntype Other struct {\n\tHeader\n}\n").findings.length, 1);
	assert.equal(run("package x\n").findings.length, 1);
	assert.equal(run(null).notJudged.length, 1);
});

const scan = (entry, set, files) => check(asRunner({ entries: [{ entry, ...set }], files }));

test("a word of the program in the shared package is red", () => {
	const set = { places: { shared: "shared" }, options: { "domain-words": ["invoice"] } };
	assert.equal(scan("shared-words", set, { "shared/log.ts": "// an Invoice line\n" }).findings.length, 1);
	assert.deepEqual(scan("shared-words", set, { "shared/log.ts": "const invoices = 1;\n", "services/shop/a.ts": "const invoice = 1;\n" }), { findings: [], notJudged: [] });
	assert.equal(scan("shared-words", set, { "shared/log.ts": null }).notJudged.length, 1);
});

test("another service's enum word outside the edge is red", () => {
	const set = { options: { enums: [{ service: "shop", words: ["refunded"] }] } };
	const files = (at) => ({ "services/shop/a.ts": "const s = \"refunded\";\n", [at]: "if (s === \"refunded\") {}\n" });
	assert.equal(scan("foreign-enums", set, files("services/till/pay.ts")).findings.length, 1);
	assert.deepEqual(scan("foreign-enums", set, files("services/till/edge/shop.ts")), { findings: [], notJudged: [] });
	assert.equal(scan("foreign-enums", set, { ...files("services/till/pay.ts"), "services/till/pay.ts": null }).notJudged.length, 1);
});

for (const [entry, set, owner] of [
	["visibility-owner", { options: { "visibility-functions": ["redact"] }, places: { "visibility-owner": "authz" } }, "authz"],
	["job-runs", { options: { "job-run-table": "redact" }, places: { "job-recorder": "jobs" } }, "jobs"],
]) {
	test(`${entry}: the name outside its owner is red`, () => {
		const code = "const q = \"redact\";\n";
		assert.equal(scan(entry, set, { "api/a.ts": code }).findings.length, 1);
		assert.deepEqual(scan(entry, set, { [`${owner}/a.ts`]: code, "api/a.ts": "const redacted = 1;\n" }), { findings: [], notJudged: [] });
		assert.equal(scan(entry, set, { "api/a.ts": null }).notJudged.length, 1);
	});
}

for (const [entry, set, path] of [
	["own-tables", {}, "services/shop/writer.ts"],
	["terminal-queries", { places: { rendering: "internal/ui" } }, "cmd/main.go"],
	["access-patterns", { places: { "access-patterns": "access.json", "key-layer": "keys" } }, "keys/orders.ts"],
	["multi-step", { places: { "command-table": "commands.json" } }, "commands.json"],
]) {
	test(`${entry}: a file without text is not judged`, () => {
		const files = { ...tree(), "access.json": "[]", [path]: null };
		const got = scan(entry, set, files);
		assert.deepEqual(got.findings, []);
		assert.equal(got.notJudged.length, 1);
	});
}

test("an import or a re-export that names a table is no read of it", () => {
	const till = { "services/till/writes.json": JSON.stringify({ stores: [], events: [] }) };
	for (const [path, text] of [
		["services/till/a.py", "from orders import total\n"],
		["services/till/a.ts", "import { total } from \"orders\";\n"],
		["services/till/a.ts", "import {\n\ttotal,\n} from \"orders\";\n"],
		["services/till/a.ts", "export * from \"orders\";\n"],
	]) {
		assert.deepEqual(scan("own-tables", {}, tree({ ...till, [path]: text })), { findings: [], notJudged: [] }, text);
	}
	const got = scan("own-tables", {}, tree({ ...till, "services/till/a.ts": "import { db } from \"db\";\nexport const q = \"select id from orders\";\n" }));
	assert.equal(got.findings.length, 1, JSON.stringify(got));
	assert.equal(got.findings[0].line, 2);
});

test("a Python key layer is read: its top-level functions, not its private ones or a class's", () => {
	const set = { places: { "access-patterns": "access.json", "key-layer": "keys" } };
	const code = "def by_customer(id):\n\tpass\n\nasync def by_day(day):\n\tpass\n\ndef _key(id):\n\tpass\n\nclass K:\n\tdef of(self):\n\t\tpass\n";
	const files = (names) => ({ "keys/orders.py": code, "access.json": JSON.stringify(names.map((n) => ({ pattern: n, function: n }))) });
	assert.deepEqual(scan("access-patterns", set, files(["by_customer", "by_day"])), { findings: [], notJudged: [] });
	assert.equal(scan("access-patterns", set, files([])).findings.length, 2);
});

const fields = (reads, of) => JSON.stringify({ schema: "provider.schema.json", reads, ...of });
const goldenList = (reads) => JSON.stringify({ golden: "provider.schema.json", reads });
const provider = (...names) => JSON.stringify({ type: "object", properties: Object.fromEntries(names.map((n) => [n, { type: "string" }])) });
// The place is "lists": every file of a case that is no provider is one of its lists.
const lists = (files, at = "lists") => scan("field-lists", { places: { "field-lists": at } }, files);

test("a listed field the provider does not give is red, and an added one passes", () => {
	const got = lists({ "lists/consumer.json": fields(["id", "total"]), "provider.schema.json": provider("id", "amount") });
	assert.deepEqual(got.notJudged, []);
	assert.deepEqual(got.findings.map((f) => [f.path, f.message]), [["lists/consumer.json", 'lists/consumer.json reads "total", which provider.schema.json does not give']]);
	const good = { "lists/consumer.json": fields(["id", "total"]), "provider.schema.json": provider("id", "total", "added") };
	assert.deepEqual(lists(good), { findings: [], notJudged: [] });
});

test("an empty list is red unless it says it is not live", () => {
	const files = (of) => ({ "lists/pay.json": fields([], of), "provider.schema.json": provider("id") });
	assert.equal(lists(files({})).findings.length, 1);
	assert.equal(lists(files({ live: true })).findings.length, 1);
	assert.deepEqual(lists(files({ live: false })), { findings: [], notJudged: [] });
});

test("a field is found in an OpenAPI answer, through a reference and a list, and in a golden", () => {
	const api = {
		openapi: "3.1.0",
		paths: { "/pay": { get: { responses: {
			200: { content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/Pay" } } } } },
			400: { content: { "application/json": { schema: { properties: { reason: {} } } } } },
		} } } },
		components: { schemas: { Pay: { properties: { id: {}, lines: { type: "array", items: { properties: { total: {} } } } } } } },
	};
	const golden = [{ id: "a", lines: [{ total: 1 }] }];
	for (const [list, given] of [[fields, api], [goldenList, golden]]) {
		const files = (reads) => ({ "lists/a.json": list(reads), "provider.schema.json": JSON.stringify(given) });
		assert.deepEqual(lists(files(["id", "lines.total"])), { findings: [], notJudged: [] });
		assert.equal(lists(files(["total", "reason", "constructor"])).findings.length, 3);
	}
});

test("a place that is not named, or holds no list, is not judged", () => {
	const files = { "consumer.fields.json": fields(["gone"]), "provider.schema.json": provider("id") };
	for (const places of [{}, { "field-lists": "lists" }, { "field-lists": [] }]) {
		const got = scan("field-lists", { places }, files);
		assert.deepEqual(got.findings, []);
		assert.equal(got.notJudged.length, 1, JSON.stringify(places));
	}
	assert.equal(lists(files, "consumer.fields.json").findings.length, 1);
	assert.equal(lists(files, ["consumer.fields.json"]).findings.length, 1);
});

test("a list or a provider that cannot be read is not judged", () => {
	const list = fields(["id"]);
	for (const files of [
		{ "lists/a.json": list },
		{ "lists/a.json": null, "provider.schema.json": provider("id") },
		{ "lists/a.json": list, "provider.schema.json": "openapi: 3.1.0\n" },
		{ "lists/a.json": JSON.stringify({ schema: "https://example.org/pay.json", reads: ["id"] }) },
	]) {
		const got = lists(files);
		assert.deepEqual(got.findings, []);
		assert.equal(got.notJudged.length, 1, JSON.stringify(files));
	}
});

const answer = (schema) => ({ get: { responses: { 200: { content: { "application/json": schema === undefined ? {} : { schema } } } } } });
const openapi = (paths, schemas = {}) => JSON.stringify({ openapi: "3.1.0", paths, components: { schemas } });
const read = (schema, reads, file) => lists({ "lists/a.json": JSON.stringify({ schema, reads }), "api.json": file });

test("a fragment names the one answer that counts", () => {
	const pay = { properties: { amount: {} } };
	const file = openapi({ "/pay": answer({ $ref: "#/components/schemas/Pay" }), "/sum": answer({ properties: { total: {} } }) }, { Pay: pay });
	assert.deepEqual(read("api.json", ["total"], file), { findings: [], notJudged: [] });
	assert.equal(read("api.json#/components/schemas/Pay", ["total"], file).findings.length, 1);
	assert.deepEqual(read("api.json#/components/schemas/Pay", ["amount"], file), { findings: [], notJudged: [] });
	const gone = read("api.json#/components/schemas/Gone", ["amount"], file);
	assert.deepEqual([gone.findings.length, gone.notJudged.length], [0, 1]);
});

test("a reference to a reference is followed, and a ring of them is not judged", () => {
	const responses = (first, others) => JSON.stringify({ openapi: "3.1.0", paths: { "/p": { get: { responses: { 200: { $ref: first } } } } }, components: { responses: others } });
	const chain = responses("#/components/responses/A", { A: { $ref: "#/components/responses/B" }, B: { content: { "application/json": { schema: { properties: { id: {} } } } } } });
	assert.deepEqual(read("api.json", ["id"], chain), { findings: [], notJudged: [] });
	const ring = responses("#/components/responses/A", { A: { $ref: "#/components/responses/B" }, B: { $ref: "#/components/responses/A" } });
	const schemaRing = openapi({ "/p": answer({ $ref: "#/components/schemas/A" }) }, { A: { $ref: "#/components/schemas/B" }, B: { $ref: "#/components/schemas/A" } });
	for (const file of [ring, schemaRing]) {
		const got = read("api.json", ["id"], file);
		assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1], file);
	}
});

test("beside an answer with no schema, a field not found is not judged", () => {
	const file = openapi({ "/a": answer({ properties: { id: {} } }), "/b": answer(undefined) });
	const got = read("api.json", ["id", "total"], file);
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
});

test("a golden is read as one, whatever its keys", () => {
	for (const [golden, sent] of [
		[{ items: [{ id: "a" }], total: 1 }, ["items.id", "total"]],
		[{ type: "pay", properties: { color: "red" } }, ["type", "properties.color"]],
	]) {
		const files = (reads) => ({ "lists/a.json": JSON.stringify({ golden: "api.json", reads }), "api.json": JSON.stringify(golden) });
		assert.deepEqual(lists(files(sent)), clean, JSON.stringify(golden));
		assert.equal(lists(files(["gone"])).findings.length, 1);
	}
});

test("a schema is read as one, and one that shows no members is not judged field by field", () => {
	const got = read("api.json", ["id"], JSON.stringify({ type: "object", required: ["id"], "x-owner": "pay" }));
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
});

test("a list with neither key, both, or a fragment on a golden is not judged", () => {
	for (const of of [{}, { schema: "api.json", golden: "api.json" }, { golden: "api.json#/a" }, { golden: 1 }]) {
		const got = lists({ "lists/a.json": JSON.stringify({ reads: ["id"], ...of }), "api.json": "{}" });
		assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1], JSON.stringify(of));
	}
});

test("a field under a keyword that is not followed is not judged", () => {
	const under = { properties: { at: {} } };
	for (const given of [{ if: {}, then: under }, { if: {}, else: under }, { dependentSchemas: { id: under } }, { dependencies: { id: under } }, { $dynamicRef: "#at" }]) {
		const got = read("api.json", ["at"], JSON.stringify({ properties: { id: {} }, ...given }));
		assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1], JSON.stringify(given));
	}
});

test("a field behind what is not followed is not judged by name, and the others are judged", () => {
	for (const given of [
		{ properties: { id: {}, at: { $ref: "other.json#/At" } } },
		{ properties: { id: {}, at: { oneOf: [{ properties: { day: {} } }] } } },
		{ properties: { id: {}, at: { anyOf: [{ properties: { day: {} } }] } } },
		{ properties: { id: {}, at: { type: "object", additionalProperties: true } } },
		{ properties: { id: {}, at: { type: "object" } } },
	]) {
		const got = lists({ "lists/a.json": fields(["at.day", "gone"]), "provider.schema.json": JSON.stringify(given) });
		assert.equal(got.findings.length, 1, JSON.stringify(got));
		assert.equal(got.notJudged.length, 1, JSON.stringify(got));
		assert.match(got.notJudged[0].reason, /"at\.day"/);
	}
	const shaped = { properties: { by: { additionalProperties: { properties: { n: {} } } } } };
	const got = lists({ "lists/a.json": fields(["by.any.n"]), "provider.schema.json": JSON.stringify(shaped) });
	assert.deepEqual(got, { findings: [], notJudged: [] });
});

const json = JSON.stringify;
const clean = { findings: [], notJudged: [] };

test("a contract with no integer number is red", () => {
	const run = (of) => scan("contract-number", { places: { contract: "openapi.json" } }, { "openapi.json": json(of) });
	assert.deepEqual(run({ "x-contract": 3 }), clean);
	for (const of of [{}, { "x-contract": "3" }, { "x-contract": 1.5 }, { info: { "x-contract": 3 } }]) assert.equal(run(of).findings.length, 1, json(of));
});

test("an event with no sample or version, and a sample of no event, are red", () => {
	const places = { "outward-events": "events/types.json", "outward-event-examples": "events/examples.json" };
	const run = (types, examples) => scan("event-samples", { places }, { "events/types.json": json(types), "events/examples.json": json(examples) });
	const v = { version: 1 };
	assert.deepEqual(run({ "run.done": v }, { "run.done": v }), clean);
	// A sample need not say a version of its own.
	assert.deepEqual(run({ "run.done": v }, { "run.done": {} }), clean);
	assert.equal(run({ "run.done": v, "run.failed": v }, { "run.done": v }).findings.length, 1);
	assert.equal(run({ "run.done": {} }, { "run.done": v }).findings.length, 1);
	assert.equal(run({ "run.done": v }, { "run.done": v, "run.gone": v }).findings.length, 1);
	assert.equal(run({ constructor: v }, {}).findings.length, 1);
	assert.equal(run({ "run.done": v }, { "run.done": null }).findings.length, 1);
});

test("a role that maps a permission not defined or not active is red", () => {
	const run = (definitions, mapped) => scan("role-mapping", { places: { permissions: "p.json" } }, { "p.json": json({ definitions, roles: { viewer: mapped } }) });
	const definitions = { "pay.read": { status: "active" }, "pay.old": { status: "retired" } };
	// A retired permission no role maps is clean.
	assert.deepEqual(run(definitions, ["pay.read"]), clean);
	for (const mapped of [["pay.old"], ["pay.write"], ["constructor"]]) assert.equal(run(definitions, mapped).findings.length, 1, json(mapped));
	assert.equal(run({}, ["pay.read"]).notJudged.length, 1);
});

const families = (of) => json({ events: { "pay.paid.v1": { owner: "pay", personal_data: false, visibility: "internal", status: "active", ...of } } });
const inCatalogue = (entry, of, subscriptions) =>
	scan(entry, { places: { "event-catalogue": "c.json", subscriptions: "s.json" } }, { "c.json": families(of), "s.json": json(subscriptions) });

test("a family short of a field, with another word, or deprecated with no sunset, is red", () => {
	const catalogue = (of) => scan("event-catalogue", { places: { "event-catalogue": "c.json" } }, { "c.json": families(of) });
	assert.deepEqual(catalogue({}), clean);
	assert.deepEqual(catalogue({ visibility: "public", status: "deprecated", sunset: "2027-01-01" }), clean);
	const bad = [{ owner: undefined }, { personal_data: "no" }, { visibility: "" }, { status: undefined }, { status: "deprecated" }];
	for (const of of [...bad, { visibility: "private" }, { visibility: "Internal" }, { status: "sunsetting" }, { status: "Deprecated" }]) {
		assert.equal(catalogue(of).findings.length, 1, json(of));
	}
});

test("another domain's subscription to an internal family is red", () => {
	const subs = (of, domain, event = "pay.paid.v1") => inCatalogue("event-subscriptions", of, [{ domain, event }]);
	assert.equal(subs({}, "shop").findings.length, 1);
	assert.deepEqual(subs({}, "pay"), clean);
	assert.deepEqual(subs({ visibility: "public" }, "shop"), clean);
	// An owner may be a team's name: the family's domain is what counts.
	assert.deepEqual(subs({ owner: "team-a", domain: "pay" }, "pay"), clean);
	assert.equal(subs({ owner: "shop", domain: "pay" }, "shop").findings.length, 1);
	for (const got of [subs({}, "shop", "gone.v1"), subs({ visibility: "private" }, "shop"), subs({ owner: undefined }, "shop")]) {
		assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
	}
});

test("a place that is not named or not tracked is not judged", () => {
	for (const entry of ["contract-number", "event-samples", "role-mapping", "event-catalogue", "event-subscriptions"]) {
		for (const places of [{}, { contract: "x.json", "outward-events": "x.json", permissions: "x.json", "event-catalogue": "x.json" }]) {
			const got = scan(entry, { places }, {});
			assert.deepEqual(got.findings, []);
			assert.equal(got.notJudged.length, 1, entry);
		}
	}
	// The catalogue is judged with no list of subscriptions named; the subscriptions wait for one.
	const only = { "event-catalogue": "c.json" };
	assert.deepEqual(scan("event-catalogue", { places: only }, { "c.json": families({}) }), clean);
	assert.equal(scan("event-subscriptions", { places: only }, { "c.json": families({}) }).notJudged.length, 1);
});

test("a read that does not name the end attribute is red", () => {
	const set = { options: { "live-reads": ["getSession"], "ttl-attribute": "expiresAt" } };
	const run = (path, code) => scan("live-reads", set, { [path]: code });
	const clean = { findings: [], notJudged: [] };
	for (const [path, code] of [
		["a.ts", "export async function getSession(\n\tid: string,\n): Promise<Session> {\n\treturn q(id, \"expiresAt > :now\");\n}\n"],
		["a.ts", "class S {\n\tasync getSession(id: string) {\n\t\treturn this.q(id, \"expiresAt\");\n\t}\n}\n"],
		["a.go", "func (s *Store) getSession(id string) Item {\n\treturn s.q(id, \"expiresAt\")\n}\n"],
		["a.py", "def getSession(\n\tid,\n):\n\n\treturn q(id, \"expiresAt\")\n"],
	]) {
		assert.deepEqual(run(path, code), clean, code);
	}
	assert.equal(run("a.ts", "export const getSession = (id) => q(id);\nconst expiresAt = 1;\n").findings.length, 1);
	assert.equal(run("a.go", "func getSession() {\n}\n\nfunc other() {\n\tq(\"expiresAt\")\n}\n").findings.length, 1);
	assert.equal(run("a.ts", "const x = 1;\n").findings.length, 1);
	assert.equal(run("a.ts", null).notJudged.length, 1);
	assert.equal(scan("live-reads", {}, { "a.ts": "" }).notJudged.length, 1);
});

const judge = (entries, files) => check(asRunner({ entries, files }));
const unjudged = (entry, files, reason, extra = {}) => {
	const got = judge([{ entry, ...extra }], files);
	assert.deepEqual(got.findings, []);
	assert.equal(got.notJudged.length, 1, JSON.stringify(got));
	assert.equal(got.notJudged[0].entry, entry);
	assert.match(got.notJudged[0].reason, reason);
};
const empty = JSON.stringify({ stores: [], events: [] });

test("a setting of the wrong type costs its own entry only", () => {
	const got = judge([{ entry: "write-list", places: { services: 5 } }, { entry: "own-tables" }], tree());
	assert.deepEqual(got.notJudged.map((n) => n.entry), ["write-list"]);
});

test("services with no code are not judged", () => {
	unjudged("write-list", { "services/shop/writes.json": empty }, /no code is under services\//);
});

test("own-tables with no list at all is not judged", () => {
	unjudged("own-tables", { "services/shop/writer.ts": code }, /no service has a list/);
});

test("terminal-queries with no code is not judged", () => {
	unjudged("terminal-queries", { "README.md": "" }, /no code/, { places: { rendering: "internal/ui" } });
});

test("a word scan whose owner holds no code, and finds nothing, is not judged", () => {
	const of = { places: { "visibility-owner": "authz" }, options: { "visibility-functions": ["canSee"] } };
	unjudged("visibility-owner", { "a.ts": "x\n" }, /no code is under authz\//, of);
});

test("settings with an empty list and no code is not judged", () => {
	unjudged("settings", { "s.json": "[]", "d.md": "" }, /no code/, { places: { settings: "s.json", "settings-doc": "d.md" } });
});

test("a YAML contract is not judged, and the reason names the JSON form", () => {
	const got = scan("contract-number", { places: { contract: "openapi.yaml" } }, { "openapi.yaml": "openapi: 3.1.0\nx-contract: 3\n" });
	assert.equal(got.findings.length, 0);
	assert.match(got.notJudged[0].reason, /YAML is not read, name the JSON form/);
});

test("a broken JSON file is not said to be YAML", () => {
	const got = scan("contract-number", { places: { contract: "openapi.json" } }, { "openapi.json": "{" });
	assert.deepEqual([got.findings.length, got.notJudged.length], [0, 1]);
	assert.match(got.notJudged[0].reason, /openapi\.json is not JSON/);
	assert.doesNotMatch(got.notJudged[0].reason, /YAML/);
});
