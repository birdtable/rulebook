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
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));

const own = (files, path) => Object.hasOwn(files, path);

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

const places = {
	tickets: "docs/register.md",
	"docs-folder": "docs/**",
	"docs-index": "docs/index.md",
	decisions: ["decisions/**", "decisions.md"],
	"rule-list": "rules.txt",
	"install-guides": "docs/install.md",
	"project-list": "projects.json",
	"profile-headings": "profile-headings.json",
	profiles: "profiles/**",
	"filler-list": "filler.json",
	"jargon-list": "jargon.json",
	howto: "docs/howto/**",
	"readme-kinds": "readme-kinds.json",
};

// A pair with before/ and after/ is a change against its base.
function run(entry, dir) {
	const before = existsSync(join(dir, "before")) ? read(join(dir, "before")) : undefined;
	const files = before ? read(join(dir, "after")) : read(dir);
	// Only the product pair has a file of kinds; the others take the defaults.
	const set = own(files, "readme-kinds.json") ? places : { ...places, "readme-kinds": undefined };
	return check({ entries: [{ entry, places: set }], files, before });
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

test("an entry without its input says why", () => {
	const got = check({
		entries: [{ entry: "agents-tickets-8-twice", places: { tickets: "t.md" } }, { entry: "docs-voice-2-filler" }],
		files: {},
	});
	assert.deepEqual(got, {
		findings: [],
		notJudged: [
			{ entry: "agents-tickets-8-twice", reason: "t.md is not there" },
			{ entry: "docs-voice-2-filler", reason: "the place filler-list is not filled" },
		],
	});
});

test("no merge base is not judged", () => {
	const entries = [{ entry: "docs-freshness-5-edited", places: { decisions: "d/**" } }];
	assert.equal(check({ entries, files: {} }).notJudged.length, 1);
	assert.deepEqual(check({ entries, files: { "d/1.md": "Status: accepted.\n" }, before: {} }), { findings: [], notJudged: [] });
});

const paths = (entry, places, files, before) => check({ entries: [{ entry, places }], files, before }).findings.map((f) => f.path);

test("a decision with front matter is held", () => {
	const at = { decisions: "d/**" };
	const record = (words) => ({ "d/1.md": `---\nstatus: accepted\n---\n\n# D-1\n\n${words}\n` });
	assert.deepEqual(paths("docs-freshness-5-edited", at, record("Now."), record("Before.")), ["d/1.md"]);
});

test("a date in a status line moves only with the words", () => {
	const at = { "docs-folder": "docs/**" };
	const doc = (date) => ({ "docs/a.md": `# A\n\nStatus: current. Type: note. As of ${date}.\n\nWords.\n` });
	assert.deepEqual(paths("docs-freshness-3-date-only", at, doc("2026-04-01"), doc("2026-03-02")), ["docs/a.md"]);
});

test("a listed term of two words is found", () => {
	const at = { "jargon-list": "j.json", howto: "h/**" };
	assert.deepEqual(paths("docs-glossary-4-jargon", at, { "j.json": '["dead letter"]', "README.md": "A dead letter waits.\n" }), ["README.md"]);
});

test("each version a workspace locks is right", () => {
	const entry = (v) => `      zod:\n        specifier: ${v}\n        version: ${v}\n`;
	const files = { "pnpm-lock.yaml": `importers:\n  a:\n    dependencies:\n${entry("3.2.0")}  b:\n    dependencies:\n${entry("4.1.0")}`, "README.md": "zod 3.2.0 and zod 4.1.0.\n" };
	assert.deepEqual(paths("docs-links-3-version", {}, files), []);
});

test("no input is not judged, never green", () => {
	const all = Object.keys(ENTRIES).map((entry) => ({ entry, places }));
	const got = check({ entries: all, files: {}, before: {} });
	assert.deepEqual(got.findings, []);
	assert.deepEqual(got.notJudged.map((n) => n.entry), Object.keys(ENTRIES));
});

test("a second value of a place taken once is refused", () => {
	const got = check({ entries: [{ entry: "agents-tickets-8-twice", places: { tickets: ["a.md", "b.md"] } }], files: {} });
	assert.deepEqual(got.notJudged, [{ entry: "agents-tickets-8-twice", reason: "the place tickets names a.md and b.md, not one" }]);
});

test("a list of the wrong shape costs its own entry alone", () => {
	const entries = [{ entry: "docs-voice-2-filler", places: { "filler-list": "f.json" } }, { entry: "docs-voice-1-dash" }];
	const got = check({ entries, files: { "f.json": "{}", "a.md": "A \u2014 b.\n" } });
	assert.deepEqual(got.notJudged, [{ entry: "docs-voice-2-filler", reason: "f.json is not a list of words" }]);
	assert.deepEqual(got.findings.map((f) => f.path), ["a.md"]);
});

test("a finding names the line of its record", () => {
	const at = { "project-list": "p.json", profiles: "profiles/**" };
	const got = check({ entries: [{ entry: "docs-samples-5-page", places: at }], files: { "p.json": '[\n  "shop",\n  "depot"\n]\n', "profiles/shop.md": "# Shop\n" } });
	assert.deepEqual(got.findings.map((f) => [f.path, f.line]), [["p.json", 3]]);
});

test("a list that is not JSON is not judged", () => {
	const got = check({ entries: [{ entry: "docs-voice-2-filler", places: { "filler-list": "f.json" } }], files: { "f.json": "- very\n", "a.md": "Very.\n" } });
	assert.deepEqual(got.notJudged, [{ entry: "docs-voice-2-filler", reason: "f.json is not JSON" }]);
});

test("a link that leaves the project is not read as a file of it", () => {
	const entry = "docs-freshness-3-back-link";
	const files = { "docs/a.md": "> Superseded 2026-12-23 by [the readme](../../README.md).\n", "README.md": "Takes over from [a](docs/a.md).\n" };
	const { findings } = check({ entries: [{ entry, places }], files });
	assert.deepEqual(findings.map((f) => [f.path, f.message]), [["docs/a.md", "../../README.md does not link back"]]);
});
