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
