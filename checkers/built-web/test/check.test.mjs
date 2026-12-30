// Runs every entry over its own pair: the bad side is found, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, ENTRIES } from "../check.mjs";
import { check as judged } from "../check.mjs";

const pairs = fileURLToPath(new URL("pairs", import.meta.url));
const OPTIONS = { "web-delivery-7-empty": { embedded: true } };

function read(dir) {
	const files = {};
	if (!existsSync(dir)) return files;
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath ?? e.path, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// A pair with before/ and after/ is a change against its base.
function run(entry, dir) {
	const before = read(join(dir, "before"));
	const all = Object.entries(existsSync(join(dir, "after")) ? read(join(dir, "after")) : read(dir));
	// A pair's dist/ is the folder the runner hands over as made.out; the rest is tracked.
	const files = Object.fromEntries(all.filter(([path]) => !path.startsWith("dist/")));
	const out = all.filter(([path]) => path.startsWith("dist/")).map(([path, text]) => ({ path, text }));
	return check({ entries: [{ entry, options: OPTIONS[entry], made: { out: { path: "dist/", files: out } } }], files, before });
}

for (const entry of Object.keys(ENTRIES)) {
	test(`${entry} over its pair`, () => {
		assert.deepEqual(run(entry, join(pairs, entry, "good")), { findings: [], notJudged: [] });
		const bad = run(entry, join(pairs, entry, "bad"));
		assert.ok(bad.findings.length, JSON.stringify(bad));
		assert.deepEqual(bad.notJudged, []);
		for (const f of bad.findings) assert.deepEqual([f.entry, f.line > 0, f.message !== "", f.path !== ""], [entry, true, true, true]);
	});
}

test("a built folder that is there and empty is an answer for the empty entry alone", () => {
	const got = (entry) => check({ entries: [{ entry, options: OPTIONS[entry], made: { out: { path: "web/dist/", files: [] } } }], files: {} });
	assert.deepEqual(got("web-delivery-7-empty").findings.map((f) => f.path), ["web/dist/"]);
	assert.deepEqual(got("web-delivery-7-server").notJudged.map((n) => n.entry), ["web-delivery-7-server"]);
});

// An entry with nothing to read says so: it never passes without having judged.
for (const entry of Object.keys(ENTRIES)) {
	test(`${entry} over an empty project`, () => {
		const got = check({ entries: [{ entry, options: OPTIONS[entry] }], files: {}, before: {} });
		assert.deepEqual(got.findings, []);
		assert.deepEqual(got.notJudged.map((n) => n.entry), [entry]);
	});
}

test("a limit that is no number, or that takes no built file, is not judged", () => {
	for (const [budget, options] of [['{"js:core": "170 KB"}'], ['{"js:core": {}}'], ['{"js:core": 10}', { classes: { core: ["none/**"] } }]]) {
		const got = check({
			entries: [{ entry: "web-speed-1", options, made: { out: { path: "dist/", files: [{ path: "dist/a.js", text: "1" }] } } }],
			files: { "budget.json": budget },
		});
		assert.deepEqual([got.findings, got.notJudged.map((n) => n.entry)], [[], ["web-speed-1"]], budget);
	}
});

test("an http load is not the listed https origin", () => {
	const got = check({
		entries: [{ entry: "web-speed-7", made: { out: { path: "dist/", files: [{ path: "dist/i.html", text: '<img src="http://a.test/x.png">' }] } } }],
		files: { "origins.json": '["https://a.test"]' },
	});
	assert.equal(got.findings.length, 1, JSON.stringify(got));
});

// What an entry cannot judge is said, not passed.
{
	const run = (entry, files, out, options) => judged({ entries: [{ entry, options, made: { out: { path: "dist/", files: out } } }], files, before: {} });
	const unjudged = (got, reason) => assert.ok(got.notJudged.some((n) => reason.test(n.reason)), JSON.stringify(got));
	const page = [{ path: "dist/a.html", text: "<p></p>" }];

	test("a comment opener inside a script hides nothing after it", () => {
		const text = "<script type=\"text/plain\">var a = '<!--';</script>\n<p onclick=\"go()\"></p>\n<!-- end -->\n";
		assert.equal(run("web-speed-2", {}, [{ path: "dist/a.html", text }]).findings.length, 1);
	});

	test("a list of another shape is not judged", () => {
		unjudged(run("web-speed-2", { "scripted.json": "[]" }, page), /not a map of pages/);
		unjudged(run("web-speed-7", { "origins.json": "{}" }, page), /not a list of origins/);
		unjudged(run("web-delivery-7-server", {}, page, { server: [] }), /server names no pattern/);
	});

	test("one pattern of a class that takes no built file is named", () => {
		const got = run("web-speed-1", { "budget.json": '{"html:core": 1000}' }, page, { classes: { core: ["**", "none/**"] } });
		unjudged(got, /none\/\*\* takes no built file/);
	});
}
