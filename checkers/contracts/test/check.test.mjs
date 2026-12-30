// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, ENTRIES } from "../check.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));
const places = JSON.parse(readFileSync(join(here, "places.json"), "utf8"));

function read(dir) {
	const files = {};
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// A pair with before/ and after/ is a change against its base.
function run(entry, dir) {
	const all = read(dir);
	const part = (name) => Object.fromEntries(Object.entries(all).flatMap(([p, t]) => (p.startsWith(name) ? [[p.slice(name.length), t]] : [])));
	const shared = Object.fromEntries(Object.entries(all).filter(([p]) => !/^(before|after)\//.test(p)));
	const base = existsSync(join(dir, "before")) ? { files: { ...shared, ...part("before/") } } : undefined;
	return check({ entries: [{ entry, places }], files: { ...shared, ...part("after/") }, base });
}

for (const { entry, pair, path } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(run(entry, join(dir, "good")), { findings: [], notJudged: [] });
		const { findings, notJudged } = run(entry, join(dir, "bad"));
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === path), `found at ${findings.map((f) => f.path)}, not at ${path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
}

test("every entry has a pair", () => {
	assert.deepEqual([...new Set(pairs.map((p) => p.entry))].sort(), Object.keys(ENTRIES).sort());
});

const judge = (entry, files, base, given = places) => check({ entries: [{ entry, places: given }], files, base });
const reasons = (answer) => answer.notJudged.map((n) => n.reason);

test("what can't be judged is not a pass", () => {
	assert.deepEqual(reasons(judge("unit-names", {})), ["no file of the place answer-schemas is there"]);
	assert.deepEqual(reasons(judge("unit-names", { "api/a.json": "{" })), ["api/a.json is not JSON"]);
	assert.deepEqual(reasons(judge("unit-names", {}, undefined, {})), ["the place answer-schemas is not filled"]);
	assert.deepEqual(reasons(judge("contract-break", { "api/a.json": "{}", "api/readers.txt": "owned" })), ["there is no merge base"]);
});

test("a contract whose readers are not declared fails", () => {
	const found = (readers) => judge("contract-break", { "api/a.json": "{}", ...readers }, { files: {} }).findings.map((f) => f.message);
	assert.deepEqual(found({}), ["api/readers.txt does not say owned or independent"]);
	assert.deepEqual(found({ "api/readers.txt": "both" }), ["api/readers.txt does not say owned or independent"]);
});

test("a change to owned readers is still judged for the readers the base had", () => {
	const files = (mode, doc) => ({ "api/readers.txt": mode, "api/a.json": JSON.stringify(doc) });
	const old = { info: { "x-contract-number": 1 }, paths: { "/a": { get: {} } } };
	const now = { info: { "x-contract-number": 2 }, paths: {} };
	const found = (was) => judge("contract-break", files("owned", now), { files: files(was, old) }).findings.length;
	assert.deepEqual([found("independent"), found("owned")], [1, 0]);
});

test("a deprecation mark opens a window for independent readers only", () => {
	const api = { info: { "x-contract-number": 1 }, paths: { "/a": { get: { deprecated: true } } } };
	const event = { type: "object", properties: { old: { deprecated: true } } };
	const found = (mode, entry, path, was, now) => {
		const side = (doc) => ({ "api/readers.txt": mode, [path]: JSON.stringify(doc) });
		return judge(entry, side(now), { files: side(was) }).findings.length;
	};
	const gone = { info: { "x-contract-number": 1 }, paths: {} };
	assert.deepEqual([found("independent", "contract-break", "api/a.json", api, gone), found("owned", "contract-break", "api/a.json", api, gone)], [0, 1]);
	assert.deepEqual([found("independent", "event-break", "events/a.json", event, { type: "object" }), found("owned", "event-break", "events/a.json", event, { type: "object" })], [0, 1]);
});

test("owned readers let a whole event family go, and a family that moves is still compared", () => {
	const family = { title: "a.done", type: "object", properties: { n: { type: "integer" } } };
	const found = (mode, now) => {
		const side = (files) => ({ "api/readers.txt": mode, "events/b.json": "{}", ...files });
		return judge("event-break", side(now), { files: side({ "events/a.json": JSON.stringify(family) }) }).findings.map((f) => f.message);
	};
	const moved = (more) => ({ "events/a2.json": JSON.stringify({ ...family, ...more }) });
	assert.deepEqual(found("owned", {}), []);
	assert.deepEqual(found("independent", {}), ["events/a.json was removed"]);
	assert.deepEqual(found("owned", moved({ properties: {} })), ["events/a.json: n was removed"]);
	assert.deepEqual(found("owned", moved({ properties: {}, "x-contract-number": 1 })), []);
	assert.deepEqual(found("independent", moved({})), []);
});

test("the default answer of an operation is read, a default value is not", () => {
	const doc = { paths: { "/a": { get: { responses: { default: { content: { "application/json": { schema: { properties: { cardTitle: {} } } } } } } } } } };
	assert.equal(judge("place-words", { "api/a.json": JSON.stringify(doc) }).findings.length, 1);
	const value = { components: { schemas: { a: { properties: { b: { default: { properties: { cardTitle: {} } } } } } } } };
	assert.deepEqual(judge("place-words", { "api/a.json": JSON.stringify(value) }).findings, []);
});

test("an envelope taken by reference counts, one left optional does not", () => {
	const fields = { schema_version: {}, eventId: {}, actor: {} };
	const base = JSON.stringify({ type: "object", properties: fields, required: Object.keys(fields) });
	const taken = { "events/a.json": JSON.stringify({ title: "a", allOf: [{ $ref: "base/envelope.json" }] }), "events/base/envelope.json": base };
	assert.deepEqual(judge("event-envelope", taken).findings, []);
	const optional = { "events/a.json": JSON.stringify({ title: "a", properties: fields, required: ["eventId", "actor"] }) };
	assert.deepEqual(judge("event-envelope", optional).findings.map((f) => f.message), ["events/a.json: the payload does not require schema_version"]);
});

test("a removed contract file and a removed operation are breaks, and a new file is not", () => {
	const readers = { "api/readers.txt": "independent" };
	const one = JSON.stringify({ paths: { "/a": { get: {} } } });
	const two = JSON.stringify({ paths: { "/a": {} } });
	const found = (files, before) => judge("contract-break", { ...readers, ...files }, { files: { ...readers, ...before } }).findings.map((f) => f.message);
	assert.deepEqual(found({ "api/b.json": "{}" }, { "api/a.json": one, "api/b.json": "{}" }), ["api/a.json was removed"]);
	assert.deepEqual(found({ "api/a.json": two }, { "api/a.json": one }), ["api/a.json: GET /a was removed"]);
	assert.deepEqual(found({ "api/a.json": one, "api/b.json": "{}" }, { "api/a.json": one }), []);
});

test("a changelog is read with CRLF ends, a fenced block and a pre-release before it", () => {
	const old = "## [2.0.0-rc.1]\n\n- A try.\n\n## [1.4.0]\n\n- A mend.\n";
	const found = (now) => judge("supply-bumps-4", { "CHANGELOG.md": now }, { files: { "CHANGELOG.md": old } }).findings.length;
	const listed = `## [2.0.0]\n\n\`\`\`sh\n# build\n\`\`\`\n\n### What consumers change\n\n- Pass one object.\n\n${old}`;
	assert.deepEqual([found(listed), found(listed.replaceAll("\n", "\r\n")), found(`## [2.0.0]\n\n- Changed.\n\n${old}`)], [0, 0, 1]);
});
