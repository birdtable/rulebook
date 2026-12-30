// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";

const check = (input) => checkInput(asRunner(input));

const here = fileURLToPath(new URL(".", import.meta.url));
const today = "2026-06-01";
const pairs = [
	{ entry: "landed", pair: "postgres.migrations.1/1", path: "migrations/0001_orders.sql" },
	{ entry: "numbers", pair: "postgres.migrations.1/2", path: "migrations/0002_note.sql" },
	{ entry: "migrations", pair: "postgres.migrations.4/1", path: "migrations/0002_total.sql" },
	{ entry: "on-delete", pair: "postgres.migrations.5/1", path: "migrations/0002_lines.sql" },
	{ entry: "down", pair: "postgres.migrations.5/2", path: "migrations/0002_note.down.sql" },
	{ entry: "schema", pair: "store.schemas.3/1", path: "db/schema.sql" },
	{ entry: "planned", pair: "postgres.migrations.2/1", path: "migrations/0002_drop.sql" },
	{ entry: "append-only", pair: "postgres.schema.5/1", path: "migrations/0001_payments.sql" },
	{ entry: "kept-schemas", pair: "postgres.schema.6/1", path: "migrations/0002_user.sql" },
	{ entry: "extensions", pair: "postgres.migrations.5/3", path: "migrations/0002_ext.sql" },
];

function read(dir) {
	const files = {};
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// The places a test names no other for: those of the two that the project holds.
const held = (files) => {
	const all = ["migrations", "db/schema.sql"];
	const there = all.filter((at) => Object.keys(files).some((path) => path === at || path.startsWith(`${at}/`)));
	return there.length ? there : all;
};
const run = (entry, files, before, place = held(files)) =>
	check({ entries: [{ entry, options: { today }, places: { files: place, plans: "plans", appendOnly: "lists/append-only.txt", keptSchemas: "lists/kept.txt" } }], files, before });

// A pair with before/ and after/ is a change against its base.
function side(entry, dir) {
	if (!existsSync(join(dir, "after"))) return run(entry, read(dir));
	return run(entry, read(join(dir, "after")), read(join(dir, "before")));
}

const paths = (got) => got.findings.map((f) => f.path);

for (const { entry, pair, path } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(side(entry, join(dir, "good")), { findings: [], notJudged: [] });
		const got = side(entry, join(dir, "bad"));
		assert.deepEqual(got.notJudged, []);
		assert.ok(paths(got).includes(path), `found at ${paths(got)}, not at ${path}`);
		for (const f of got.findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
}

test("every entry has a pair", () => {
	assert.deepEqual(pairs.map((p) => p.entry).sort(), Object.keys(ENTRIES).sort());
});

const migrations = (files) => Object.fromEntries(Object.entries(files).map(([name, text]) => [`migrations/${name}`, text]));
const based = (entry, before, after) => run(entry, migrations(after), migrations(before));

const header = (mark) => `${mark}\n-- readers: the api\nALTER TABLE orders ADD COLUMN total bigint;`;
const old = header("-- contract-by: 2026-05-31 column orders.legacy_total");
const expand = (files) => run("migrations", migrations(files)).findings.length;

test("a date past with no drop fails; on its day it passes", () => {
	assert.equal(expand({ "2_expand.sql": old }), 1);
	const onDay = { entries: [{ entry: "migrations", options: { today: "2026-05-31" }, places: { files: "migrations" } }] };
	assert.deepEqual(check({ ...onDay, files: migrations({ "2_expand.sql": old }) }).findings, []);
});

test("a later migration that drops the column, or its table, settles it", () => {
	for (const sql of [
		"ALTER TABLE orders DROP COLUMN legacy_total;",
		"alter table if exists only public.orders add column x int, drop legacy_total cascade;",
		'ALTER TABLE "orders" DROP COLUMN IF EXISTS "legacy_total";',
		"DROP TABLE IF EXISTS a, orders;",
	]) {
		assert.equal(expand({ "2_expand.sql": old, "10_contract.sql": sql }), 0, sql);
	}
});

test("a drop that is earlier, quoted, commented or of something else settles nothing", () => {
	for (const [name, sql] of [
		["1_before.sql", "ALTER TABLE orders DROP COLUMN legacy_total;"],
		["10_a.sql", "-- ALTER TABLE orders DROP COLUMN legacy_total;"],
		["10_b.sql", "/* DROP TABLE orders; */"],
		["10_c.sql", "SELECT 'DROP TABLE orders;';"],
		["10_d.sql", "DO $x$ BEGIN DROP TABLE orders; END $x$;"],
		["10_e.sql", "ALTER TABLE orders DROP CONSTRAINT legacy_total;"],
		["10_f.sql", "ALTER TABLE orders ALTER COLUMN legacy_total DROP NOT NULL;"],
		["10_g.sql", "ALTER TABLE other DROP COLUMN legacy_total;"],
	]) {
		assert.equal(expand({ "2_expand.sql": old, [name]: sql }), 1, sql);
	}
});

test("a header that cannot be read, or with no readers, fails", () => {
	for (const mark of [
		"-- contract-by: 2027-01-31",
		"-- contract-by: 2027-02-30 table orders_old",
		"-- contract-by: 2027-01-31 column legacy_total",
		"-- contract-by soon",
		"/* contract-by: 2027-01-31 table orders_old */",
		"/* orders\n * contract-by: 2027-01-31 table orders_old\n */",
	]) {
		assert.equal(expand({ "2_expand.sql": header(mark) }), 1, mark);
	}
	assert.equal(expand({ "1.sql": "-- contract-by: 2027-01-31 table orders_old" }), 1);
});

test("a name is matched in any case, in the header and in the drop", () => {
	const camel = header("-- contract-by: 2026-05-31 column Order.legacyTotal");
	assert.equal(expand({ "2.sql": camel }), 1);
	assert.equal(expand({ "2.sql": camel, "10.sql": 'ALTER TABLE "Order" DROP COLUMN "legacyTotal";' }), 0);
});

test("STRICT beside another option passes, as does what is no plain table", () => {
	const strict = [
		"CREATE TABLE a (x TEXT PRIMARY KEY, y TEXT CHECK (y IN ('a;)', 'b'))) WITHOUT ROWID, STRICT;",
		"CREATE TEMP TABLE b (x ANY) strict;",
		"CREATE VIRTUAL TABLE c USING fts5(x);",
		"CREATE TABLE sqlite_sequence(name,seq);",
		"CREATE INDEX i ON a (y);",
	];
	assert.deepEqual(run("schema", { "db/schema.sql": strict.join("\n") }).findings, []);
	const loose = run("schema", { "db/schema.sql": "CREATE TABLE a (x TEXT) STRICT;\n\ncreate table strict (x TEXT);" });
	assert.deepEqual(loose.findings, [
		{ entry: "schema", path: "db/schema.sql", line: 3, message: "table strict is not STRICT" },
	]);
});

test("the base's migrations stay as they are", () => {
	const before = { "0001_a.sql": "CREATE TABLE a (id int REFERENCES b);" };
	for (const entry of ["landed", "numbers", "on-delete", "down"]) {
		// a landed file is not read for what it says, or it would be red for ever
		assert.deepEqual(based(entry, before, before), { findings: [], notJudged: [] }, entry);
	}
	assert.equal(based("landed", before, {}).findings.length, 1);
});

test("an R__ file of the base may change, and its down file may go but not change", () => {
	assert.deepEqual(paths(based("landed", { "R__view.sql": "a" }, { "R__view.sql": "b" })), []);
	assert.deepEqual(paths(based("landed", { "1_a.down.sql": "a" }, {})), []);
	assert.deepEqual(paths(based("landed", { "1_a.down.sql": "a" }, { "1_a.down.sql": "b" })), [
		"migrations/1_a.down.sql",
	]);
});

test("two landed files with one number stay; a new third one is found", () => {
	const landed = { "0001_b.sql": "", "0001_c.sql": "" };
	assert.deepEqual(paths(based("numbers", landed, landed)), []);
	assert.deepEqual(paths(based("numbers", landed, { ...landed, "0001_d.sql": "" })), ["migrations/0001_d.sql"]);
	assert.deepEqual(paths(based("numbers", landed, { ...landed, "0001_a.sql": "" })), ["migrations/0001_a.sql"]);
});

test("a date is no number; up and down are one migration; a bare number is one", () => {
	assert.deepEqual(paths(based("numbers", {}, { "2024-01-31-a.sql": "", "2024-02-01-b.sql": "" })), []);
	assert.deepEqual(paths(based("numbers", {}, { "0002_b.up.sql": "", "0002_b.down.sql": "" })), []);
	assert.equal(based("numbers", {}, { "0002.sql": "", "0002_note.sql": "" }).findings.length, 1);
});

test("a REFERENCES with its ON DELETE, and one that makes no key, pass", () => {
	for (const text of [
		"ALTER TABLE c ADD FOREIGN KEY (x) REFERENCES b (id) MATCH FULL ON UPDATE CASCADE ON DELETE SET NULL (x);",
		"GRANT REFERENCES ON TABLE b TO app;",
		"-- REFERENCES b\nSELECT 'REFERENCES b';",
	]) {
		assert.deepEqual(paths(based("on-delete", {}, { "0002_b.sql": text })), [], text);
	}
	const two = "CREATE TABLE c (x int REFERENCES b, y int REFERENCES b ON DELETE CASCADE);";
	assert.equal(based("on-delete", {}, { "0002_b.sql": two }).findings.length, 1);
});

test("an entry without its input says why, and is never green", () => {
	const reason = (got) => [got.findings.length, got.notJudged.map((n) => n.reason)];
	const files = migrations({ "1.sql": "" });
	assert.deepEqual(reason(check({ entries: [{ entry: "schema" }], files })), [0, ["the place files is not filled"]]);
	assert.deepEqual(reason(run("schema", files, undefined, "db")), [0, ["no .sql file at db"]]);
	for (const entry of ["landed", "numbers", "on-delete", "down"]) {
		assert.deepEqual(reason(run(entry, files)), [0, ["there is no merge base to compare with"]], entry);
		// a base with no migration is a new project: every file is new
		assert.deepEqual(reason(run(entry, files, {})), [0, []], entry);
	}
});

test("a place may be a glob, a file or a folder", () => {
	for (const place of ["db/**", "**/schema.sql", "db/schema.sql", "db/"]) {
		assert.equal(run("schema", { "db/schema.sql": "CREATE TABLE a (x TEXT);" }, undefined, place).findings.length, 1, place);
	}
});

const drop = "ALTER TABLE orders DROP COLUMN legacy_total;";

test("a drop in a down file settles nothing", () => {
	assert.equal(expand({ "1_a.sql": old, "2_b.down.sql": drop }), 1);
});

test("a drop in another folder settles nothing", () => {
	const at = (second) => run("migrations", { "a/migrations/1_a.sql": old, [second]: drop }, undefined, "**/migrations/**");
	assert.equal(at("b/migrations/2_b.sql").findings.length, 1);
	assert.equal(at("a/migrations/2_b.sql").findings.length, 0);
});

test("a virtual table's shadow tables need no STRICT", () => {
	const virtual = "CREATE VIRTUAL TABLE docs USING fts5(body);\n";
	const schema = (text) => run("schema", { "db/schema.sql": text }).findings;
	assert.deepEqual(schema(`${virtual}CREATE TABLE IF NOT EXISTS 'docs_data'(id INTEGER, block BLOB);`), []);
	assert.match(schema(`${virtual}CREATE TABLE 'notes'(id INTEGER);`)[0].message, /table notes /);
	assert.equal(schema("CREATE TABLE docs_data(id INTEGER);").length, 1);
});

test("a backslash quote in an E string ends nothing", () => {
	const sql = "INSERT INTO t VALUES (E'it\\'s');\nALTER TABLE a ADD b int REFERENCES c (id);\nSELECT 'x';";
	assert.deepEqual(based("on-delete", {}, { "2_b.sql": sql }).findings.map((f) => f.line), [2]);
});

test("a truncate and a new type need a plan too, and an old plan is none", () => {
	for (const sql of ["TRUNCATE orders;", "ALTER TABLE orders ALTER COLUMN total TYPE int;", "alter table orders alter total set data type text;", "DROP SCHEMA billing;"]) {
		assert.equal(based("planned", {}, { "2_x.sql": sql }).findings.length, 1, sql);
	}
	assert.equal(based("planned", {}, { "2_x.sql": "ALTER TABLE orders ALTER COLUMN total SET NOT NULL;" }).findings.length, 0);
	const files = { ...migrations({ "2_x.sql": "DROP TABLE orders;" }), "plans/old.md": "2_x.sql" };
	assert.equal(run("planned", files, { "plans/old.md": "2_x.sql" }).findings.length, 1);
});

test("with no place for the plans it is not judged", () => {
	const got = check({ entries: [{ entry: "planned", places: { files: "migrations" } }], files: {}, before: {} });
	assert.equal(got.notJudged.length, 1);
});

test("a file with no text among the plans hides nothing", () => {
	const files = { ...migrations({ "2_x.sql": "DROP TABLE orders;" }), "plans/drawing.png": null };
	const got = run("planned", files, { "plans/drawing.png": null });
	assert.deepEqual(got.notJudged, []);
	assert.equal(got.findings.length, 1);
});

const reasons = (got) => got.notJudged.map((n) => n.reason).join("; ");

test("with every migration gone, the entries of new files are not judged", () => {
	for (const entry of ["numbers", "on-delete", "down", "planned"]) {
		assert.match(reasons(run(entry, {}, migrations({ "1_a.sql": "SELECT 1;" }))), /no \.sql file at/, entry);
	}
});

test("a named place with no file is named, though another holds one", () => {
	const got = run("schema", { "db/schema.sql": "CREATE TABLE a (b int) STRICT;" }, undefined, ["db/schema.sql", "old"]);
	assert.equal(reasons(got), "no .sql file at old");
});

test("landed over migrations moved to the place names a file that is gone", () => {
	assert.match(reasons(run("landed", migrations({ "1_a.sql": "SELECT 1;" }), { "old/1_a.sql": "SELECT 1;" })), /old\/1_a\.sql of the base is gone/);
});

test("one entry's error does not take the others' answers", () => {
	// The text is no text, so it goes in without the runner's digest of it.
	const got = checkInput({
		entries: [
			{ entry: "schema", places: { files: "bad" } },
			{ entry: "schema", places: { files: "good" } },
		],
		files: { "bad/a.sql": 1, "good/a.sql": "CREATE TABLE a (b int);" },
	});
	assert.deepEqual([got.findings.length, got.notJudged.length], [1, 1]);
});

test("base settings that name another folder are named, and a first adoption is said in a note", () => {
	const files = { "db/1.sql": "select 1;" };
	const run = (basePlaces, before = files) => check({ entries: [{ entry: "landed", places: { files: "db" }, basePlaces }], files, before });
	assert.ok(run({ files: "old" }).notJudged.some((n) => n.reason.includes("name old for files")));
	assert.ok(run(null).notJudged.some((n) => n.reason.includes("can't be read")));
	assert.ok(run({}, {}).notes.some((n) => n.message.endsWith("nothing to compare with")));
});

test("append-only, kept-schemas and extensions: what each passes, and nothing to judge is not a pass", () => {
	const made = "CREATE TABLE public.payments (id int);\n";
	const list = { "lists/append-only.txt": "payments\n", "lists/kept.txt": "auth\n" };
	const only = (entry, sql, more = list) => run(entry, { ...more, "migrations/1.sql": sql }, undefined, "migrations");
	const two = "CREATE TRIGGER a BEFORE UPDATE ON payments BEGIN SELECT RAISE(ABORT, 'no'); END;\nCREATE TRIGGER b BEFORE DELETE ON payments BEGIN SELECT RAISE(ABORT, 'no'); END;";
	assert.deepEqual(only("append-only", made + two).findings, []);
	assert.equal(only("append-only", `${made}CREATE TRIGGER a AFTER UPDATE OR DELETE ON payments EXECUTE FUNCTION no();`).findings.length, 1);
	assert.equal(only("append-only", `${made}CREATE TRIGGER a BEFORE UPDATE OF total OR DELETE ON payments EXECUTE FUNCTION no();`).findings.length, 1);
	assert.equal(only("append-only", "SELECT 1;").notJudged.length, 1);
	assert.equal(only("append-only", made, {}).notJudged.length, 1);
	assert.equal(only("kept-schemas", "SELECT 'auth.users'; -- auth.users\nSELECT auth FROM t;").findings.length, 0);
	assert.equal(only("kept-schemas", 'SELECT * FROM "auth".users;').findings.length, 1);
	assert.equal(only("kept-schemas", "SELECT 1;", { "lists/kept.txt": "# none\n" }).notJudged.length, 1);
	assert.equal(only("extensions", "SELECT * FROM dblink('x', 'y');\nCREATE SERVER s FOREIGN DATA WRAPPER w;").findings.length, 2);
	assert.equal(only("extensions", "CREATE TABLE extension (server text);").findings.length, 0);
	assert.equal(only("extensions", "CREATE TABLE dblink_jobs (id int);").findings.length, 0);
});
